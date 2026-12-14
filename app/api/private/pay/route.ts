import { NextResponse } from "next/server";
import { SquareError } from "square";
import { buildSquarePaymentIdempotencyKey } from "@/lib/blobVault";
import { timingSafeSecretEqual } from "@/lib/internalApiAuth";
import { getInternalOrderById, updateInternalOrderPaymentById } from "@/lib/orders";
import { getPrivateRidePricingForDate } from "@/lib/pricing";
import { PRIVATE_RIDE_OPTIONS } from "@/lib/rideCatalog";
import { sendSharedBookingConfirmation, VERIFIED_SUPPORT_CONTACT } from "@/lib/sharedConfirmation";
import { siteOrigin, squareClient, squareLocationId } from "@/lib/square";

export const runtime = "nodejs";

type Body = {
  internalOrderId?: string;
  squareOrderId?: string;
  sourceId?: string;
  dccHandoffId?: string;
  bookingToken?: string;
  paymentOption?: string;
};

function requiredString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function positiveMoney(value: unknown) {
  const parsed = numberValue(value);
  return parsed && parsed > 0 ? parsed : null;
}

function readRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function optionPrice(option: (typeof PRIVATE_RIDE_OPTIONS)[number]) {
  return positiveMoney(option.priceLabel.replace(/[^0-9.]/g, ""));
}

function resolvePrivateOrderTotalDue(order: Awaited<ReturnType<typeof getInternalOrderById>>) {
  if (!order) return null;

  const payment = readRecord(order.payment);
  const booking = readRecord(order.booking);
  const payload = readRecord(order.rezdyBookingPayload);

  const storedTotal =
    positiveMoney(payment?.totalDue) ||
    positiveMoney(payment?.amount) ||
    positiveMoney(booking?.totalDue) ||
    positiveMoney(payload?.totalDue);
  if (storedTotal) return storedTotal;

  const productCode = typeof order?.productCode === "string" ? order.productCode : "";
  const productSlug =
    (typeof booking?.productSlug === "string" ? booking.productSlug : "") ||
    (typeof payload?.option === "string" ? payload.option : "");
  const option = PRIVATE_RIDE_OPTIONS.find((candidate) =>
    candidate.dccProduct === productCode || candidate.slug === productSlug
  );
  const serviceDate =
    (typeof booking?.date === "string" ? booking.date : "") ||
    (typeof payload?.date === "string" ? payload.date : "") ||
    (typeof order?.createdAt === "string" ? order.createdAt : "");
  const price = option
    ? getPrivateRidePricingForDate({
        optionSlug: option.slug,
        serviceDate,
        legacyAmount: positiveMoney(booking?.unitPriceUsd) || positiveMoney(payload?.unitPriceUsd),
      }).priceUsd || optionPrice(option)
    : null;
  if (!price) return null;

  const quantity =
    positiveMoney(booking?.quantity) ||
    positiveMoney(payload?.qty) ||
    1;

  return price * Math.max(1, Math.floor(quantity));
}

function moneyAmountDollars(value: unknown) {
  const parsed = numberValue(value);
  return parsed && parsed > 0 ? parsed / 100 : null;
}

function squarePaymentError(error: unknown) {
  if (!(error instanceof SquareError)) return null;

  const squareError = error.errors[0];
  const code = squareError?.code || "PAYMENT_FAILED";
  const category = squareError?.category || "PAYMENT_METHOD_ERROR";

  if (category === "PAYMENT_METHOD_ERROR") {
    if (code === "INSUFFICIENT_FUNDS") {
      return {
        status: 402,
        code,
        category,
        message: "The card was declined for insufficient funds. Please try another card or contact the card issuer.",
      };
    }

    if (code === "CVV_FAILURE" || code === "VERIFY_CVV_FAILURE") {
      return {
        status: 402,
        code,
        category,
        message: "The card security code was declined. Please check the CVV and try again.",
      };
    }

    if (code === "ADDRESS_VERIFICATION_FAILURE" || code === "VERIFY_AVS_FAILURE") {
      return {
        status: 402,
        code,
        category,
        message: "The billing details were declined. Please check the card ZIP code and try again.",
      };
    }

    return {
      status: 402,
      code,
      category,
      message: "The card was declined. Please try another card or contact the card issuer.",
    };
  }

  return {
    status: error.statusCode && error.statusCode >= 400 ? error.statusCode : 409,
    code,
    category,
    message: "Square could not process this payment. Please try again or contact support.",
  };
}

async function getInternalOrderWithRetry(internalOrderId: string) {
  const delays = [0, 150, 350, 750, 1500, 2500];

  for (const delayMs of delays) {
    if (delayMs > 0) await sleep(delayMs);
    const order = await getInternalOrderById(internalOrderId);
    if (order) return order;
  }

  return null;
}

async function getSquareOrderTotalDue(squareOrderId: string) {
  const squareOrder = await squareClient().orders.get({ orderId: squareOrderId });
  const amount = squareOrder.order?.totalMoney?.amount;
  return moneyAmountDollars(amount);
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const internalOrderId = requiredString(body.internalOrderId);
  const clientSquareOrderId = requiredString(body.squareOrderId);
  const sourceId = requiredString(body.sourceId);
  const bookingTokenFromBody = requiredString(body.bookingToken);

  if (!internalOrderId || !sourceId) {
    return NextResponse.json({ error: "Missing payment details" }, { status: 400 });
  }

  const order = await getInternalOrderWithRetry(internalOrderId);
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const storedBookingToken = typeof order.bookingToken === "string" ? order.bookingToken.trim() : "";
  if (
    storedBookingToken &&
    (!bookingTokenFromBody || !timingSafeSecretEqual(bookingTokenFromBody, storedBookingToken))
  ) {
    return NextResponse.json({ error: "Invalid booking authorization" }, { status: 403 });
  }

  const bookingToken = storedBookingToken || bookingTokenFromBody;
  const successUrl = `${siteOrigin()}/booking/${encodeURIComponent(bookingToken || internalOrderId)}`;

  const existingPaymentStatus = typeof order?.payment?.status === "string"
    ? order.payment.status.trim().toLowerCase()
    : "";
  const requestedPaymentOption = requiredString(body.paymentOption).toLowerCase()
    || (typeof order?.payment?.paymentOption === "string" ? order.payment.paymentOption.trim().toLowerCase() : "");
  const depositAlreadyCaptured =
    existingPaymentStatus === "deposit_paid" ||
    (requestedPaymentOption === "deposit" &&
      (existingPaymentStatus === "partial" || (positiveMoney(order?.payment?.totalPaid) ?? 0) > 0));

  if (existingPaymentStatus === "paid" || depositAlreadyCaptured) {
    return NextResponse.json({
      ok: true,
      alreadyPaid: true,
      internalOrderId,
      bookingToken: bookingToken || null,
      successUrl,
      redirectUrl: successUrl,
      confirmationEmailSent: Boolean(order?.payment?.confirmationEmailSent),
      supportEmail: VERIFIED_SUPPORT_CONTACT.email,
      supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
      support: VERIFIED_SUPPORT_CONTACT,
    });
  }

  const storedSquareOrderId =
    (typeof order.payment?.squareOrderId === "string" ? order.payment.squareOrderId.trim() : "") ||
    (typeof order.booking?.squareOrderId === "string" ? order.booking.squareOrderId.trim() : "");
  if (storedSquareOrderId && clientSquareOrderId && clientSquareOrderId !== storedSquareOrderId) {
    return NextResponse.json({ error: "Order reference mismatch" }, { status: 400 });
  }
  const resolvedSquareOrderId = storedSquareOrderId || clientSquareOrderId;
  const totalDue =
    resolvePrivateOrderTotalDue(order) ||
    (storedSquareOrderId ? await getSquareOrderTotalDue(storedSquareOrderId).catch(() => null) : null);
  const dccHandoffId = requiredString(body.dccHandoffId)
    || (typeof order?.payment?.dccHandoffId === "string" ? order.payment.dccHandoffId.trim() : "");

  if (!totalDue) {
    return NextResponse.json({
      error: "Checkout is missing order details",
      supportEmail: VERIFIED_SUPPORT_CONTACT.email,
      supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
      support: VERIFIED_SUPPORT_CONTACT,
    }, { status: 409 });
  }

  const amountCents = Math.round(totalDue * 100);
  const idempotencyKey = buildSquarePaymentIdempotencyKey(
    "private",
    internalOrderId,
    sourceId,
    amountCents,
  );

  try {
    const response = await squareClient().payments.create({
      sourceId,
      idempotencyKey,
      amountMoney: {
        amount: BigInt(amountCents),
        currency: "USD",
      },
      autocomplete: true,
      locationId: squareLocationId(),
      orderId: resolvedSquareOrderId || undefined,
      referenceId: internalOrderId,
      note: dccHandoffId
        ? `PARR private ride ${internalOrderId} | dcc:${dccHandoffId}`
        : `PARR private ride ${internalOrderId}`,
    });

    const payment = response.payment;
    if (!payment || payment.status !== "COMPLETED") {
      return NextResponse.json({
        error: "Square did not complete the payment",
        supportEmail: VERIFIED_SUPPORT_CONTACT.email,
        supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
        support: VERIFIED_SUPPORT_CONTACT,
      }, { status: 409 });
    }

    let updatedOrder = null;
    const updatePayload = {
      bookingStatus: "confirmed",
      paymentStatus: "paid",
      bookingPatch: {
        status: "confirmed",
        orderNumber: resolvedSquareOrderId || internalOrderId,
      },
      paymentPatch: {
        status: "paid",
        totalPaid: totalDue,
        dccHandoffId: dccHandoffId || null,
        handoffMode: "embedded_square",
        handoffUrl: null,
        operatorAction: "Private ride checkout completed on Party at Red Rocks.",
        squareOrderId: resolvedSquareOrderId || null,
        squarePaymentId: typeof payment.id === "string" ? payment.id : null,
        receiptUrl: typeof payment.receiptUrl === "string" ? payment.receiptUrl : null,
      },
      eventType: "internal.order.private_payment_completed",
      payload: {
        internalOrderId,
        squareOrderId: resolvedSquareOrderId || null,
        squarePaymentId: typeof payment.id === "string" ? payment.id : null,
        dccHandoffId: dccHandoffId || null,
      },
    } as const;

    for (const delayMs of [0, 150, 350, 750, 1500, 2500]) {
      if (delayMs > 0) await sleep(delayMs);
      updatedOrder = await updateInternalOrderPaymentById(internalOrderId, updatePayload);
      if (updatedOrder) break;
    }

    if (!updatedOrder) {
      updatedOrder = await getInternalOrderWithRetry(internalOrderId);
    }
    const emailResult = await sendSharedBookingConfirmation(updatedOrder).catch(() => ({ sent: false as const }));
    const confirmationEmailSent = Boolean(emailResult?.sent);

    return NextResponse.json({
      ok: true,
      internalOrderId,
      bookingToken: bookingToken || null,
      successUrl,
      redirectUrl: successUrl,
      confirmationEmailSent,
      supportEmail: VERIFIED_SUPPORT_CONTACT.email,
      supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
      support: VERIFIED_SUPPORT_CONTACT,
    });
  } catch (error) {
    const paymentError = squarePaymentError(error);
    if (paymentError) {
      return NextResponse.json({
        error: paymentError.message,
        code: paymentError.code,
        category: paymentError.category,
        supportEmail: VERIFIED_SUPPORT_CONTACT.email,
        supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
        support: VERIFIED_SUPPORT_CONTACT,
      }, { status: paymentError.status });
    }

    const message = error instanceof Error ? error.message : "Failed to process payment";
    return NextResponse.json({
      error: message,
      supportEmail: VERIFIED_SUPPORT_CONTACT.email,
      supportPhone: VERIFIED_SUPPORT_CONTACT.phone,
      support: VERIFIED_SUPPORT_CONTACT,
    }, { status: 409 });
  }
}
