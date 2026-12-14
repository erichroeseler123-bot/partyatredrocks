import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  getInternalOrderByAnyReference,
  getInternalOrderByPublicToken,
  saveInternalOrder,
  upsertRezdyNativeOrderMirror,
} from "@/lib/orders";
import {
  PATCH as patchBookingNotesRoute,
  POST as postBookingNotesRoute,
} from "@/app/api/booking/[token]/notes/route";
import { POST as postPayBalanceRoute } from "@/app/api/pay-balance/route";
import { POST as postPayBalanceTelemetryRoute } from "@/app/api/pay-balance/telemetry/route";
import { POST as postPrivatePayRoute } from "@/app/api/private/pay/route";
import { GET as getCleanupGuidesRoute } from "@/app/api/cron/cleanup-guides/route";
import { GET as getCronSyncRoute } from "@/app/api/cron/sync/route";
import { POST as postPublishRoute } from "@/app/api/publish/route";
import { POST as postGeminiContentRoute } from "@/app/api/gemini-content/route";
import { GET as getRezdyAvailabilityRoute } from "@/app/api/rezdy/availability/route";

function snapshotEnv(keys: string[]): Record<string, string | undefined> {
  const snap: Record<string, string | undefined> = {};
  for (const key of keys) {
    snap[key] = process.env[key];
  }
  return snap;
}

function restoreEnv(snap: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(snap)) {
    if (typeof value === "undefined") {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

test("P0-1: Booking-token lookup blocks guessable sessionKey dates and non-token references on public routes", async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "parr-p0-booking-token-"));
  const envKeys = [
    "ORDER_DB_PATH",
    "ORDER_LOG_PATH",
    "BOOKING_LEDGER_PATH",
    "VERCEL",
    "BLOB_READ_WRITE_TOKEN",
  ];
  const snap = snapshotEnv(envKeys);

  process.env.ORDER_DB_PATH = path.join(tempDir, "orders.sqlite");
  process.env.ORDER_LOG_PATH = path.join(tempDir, "orders.ndjson");
  process.env.BOOKING_LEDGER_PATH = path.join(tempDir, "booking-ledger.csv");
  delete process.env.VERCEL;
  delete process.env.BLOB_READ_WRITE_TOKEN;

  t.after(() => {
    restoreEnv(snap);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const mirrored = await upsertRezdyNativeOrderMirror({
    orderNumber: "RZD-P0-SEC-1001",
    resellerReference: "PARR-P0-REF-1001",
    dccProductCode: "parr-suburban",
    rezdyProductCode: "P94HN4",
    serviceDate: "2027-06-15",
    canonicalShowId: "rr-2027-06-15-test-show",
    startTimeLocal: "2027-06-15 00:00:00",
    partySize: 4,
    customer: {
      firstName: "Private",
      lastName: "Rider",
      email: "private.rider@example.com",
      phone: "+17205550199",
    },
    pickup: { address: "1550 Court Pl, Denver, CO 80202" },
    totalChargedUsd: 518.96,
    basePriceUsd: 499,
    bookingFeeUsd: 19.96,
    rezdyBookingPayload: { orderNumber: "RZD-P0-SEC-1001" },
  });

  assert.ok(mirrored.internalOrderId);
  assert.ok(mirrored.bookingToken);

  // Guessable date / sessionKey must NEVER resolve via any lookup helper
  assert.equal(await getInternalOrderByAnyReference("2027-06-15"), null);
  assert.equal(await getInternalOrderByAnyReference("20270615"), null);
  assert.equal(await getInternalOrderByPublicToken("2027-06-15"), null);

  // Public token lookup must reject Rezdy refs, reseller refs, and internalOrderId when bookingToken exists
  assert.equal(await getInternalOrderByPublicToken("RZD-P0-SEC-1001"), null);
  assert.equal(await getInternalOrderByPublicToken("PARR-P0-REF-1001"), null);
  assert.equal(await getInternalOrderByPublicToken(mirrored.internalOrderId), null);

  // Exact cryptographic bookingToken succeeds
  const resolvedByToken = await getInternalOrderByPublicToken(mirrored.bookingToken);
  assert.equal(resolvedByToken?.internalOrderId, mirrored.internalOrderId);

  // Internal/verified reference lookup still resolves Rezdy orderNumber & resellerReference
  const resolvedByRef = await getInternalOrderByAnyReference("RZD-P0-SEC-1001");
  assert.equal(resolvedByRef?.internalOrderId, mirrored.internalOrderId);

  // Public notes endpoints reject date-based and Rezdy-ref tampering with 404
  for (const forbiddenToken of ["2027-06-15", "RZD-P0-SEC-1001", mirrored.internalOrderId]) {
    const patchRes = await patchBookingNotesRoute(
      new Request(`https://www.partyatredrocks.com/api/booking/${forbiddenToken}/notes`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: "Tampered pickup address" }),
      }),
      { params: Promise.resolve({ token: forbiddenToken }) },
    );
    assert.equal(patchRes.status, 404, `PATCH notes must reject ${forbiddenToken}`);

    const postRes = await postBookingNotesRoute(
      new Request(`https://www.partyatredrocks.com/api/booking/${forbiddenToken}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: "Tampered pickup address" }),
      }),
      { params: Promise.resolve({ token: forbiddenToken }) },
    );
    assert.equal(postRes.status, 404, `POST notes must reject ${forbiddenToken}`);
  }

  // Public pay-balance & telemetry routes reject date-based tokens with 404
  const telemetryRes = await postPayBalanceTelemetryRoute(
    new Request("https://www.partyatredrocks.com/api/pay-balance/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "2027-06-15", eventType: "payment_page_viewed" }),
    }),
  );
  assert.equal(telemetryRes.status, 404);

  const payBalanceRes = await postPayBalanceRoute(
    new Request("https://www.partyatredrocks.com/api/pay-balance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "2027-06-15", sourceId: "cnon:card-nonce-ok" }),
    }),
  );
  assert.equal(payBalanceRes.status, 404);

  // Real bookingToken can still update notes cleanly
  const validPatch = await patchBookingNotesRoute(
    new Request(`https://www.partyatredrocks.com/api/booking/${mirrored.bookingToken}/notes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: "Lobby pickup at 5:30 PM" }),
    }),
    { params: Promise.resolve({ token: mirrored.bookingToken }) },
  );
  assert.equal(validPatch.status, 200);
  const afterValidPatch = await getInternalOrderByPublicToken(mirrored.bookingToken);
  assert.equal(afterValidPatch?.notes, "Lobby pickup at 5:30 PM");
});

test("P0-2: POST /api/private/pay ignores client-supplied totalDue and enforces order existence, bookingToken, and squareOrderId", async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "parr-p0-private-pay-"));
  const envKeys = [
    "ORDER_DB_PATH",
    "ORDER_LOG_PATH",
    "BOOKING_LEDGER_PATH",
    "VERCEL",
    "BLOB_READ_WRITE_TOKEN",
    "SQUARE_ENVIRONMENT",
    "SQUARE_ACCESS_TOKEN",
    "SQUARE_LOCATION_ID",
    "RESEND_API_KEY",
  ];
  const snap = snapshotEnv(envKeys);
  const originalFetch = globalThis.fetch;

  process.env.ORDER_DB_PATH = path.join(tempDir, "orders.sqlite");
  process.env.ORDER_LOG_PATH = path.join(tempDir, "orders.ndjson");
  process.env.BOOKING_LEDGER_PATH = path.join(tempDir, "booking-ledger.csv");
  process.env.SQUARE_ENVIRONMENT = "sandbox";
  process.env.SQUARE_ACCESS_TOKEN = "sq0atp-sandbox-test-token";
  process.env.SQUARE_LOCATION_ID = "LOC-SANDBOX-1";
  delete process.env.VERCEL;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.RESEND_API_KEY;

  const capturedSquarePaymentBodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (input, init): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("squareupsandbox.com/v2/payments")) {
      const parsedBody =
        typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      capturedSquarePaymentBodies.push(parsedBody);
      return new Response(
        JSON.stringify({
          payment: {
            id: "sq_pay_p0_verified_1",
            status: "COMPLETED",
            order_id: parsedBody.order_id ?? "sq_server_order_499",
            receipt_url: "https://squareup.com/receipt/preview/p0-test",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ error: "unexpected_network_call" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
    restoreEnv(snap);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const savedOrder = await saveInternalOrder({
    rezdyBookingReference: null,
    productCode: "parr-suburban",
    sessionKey: null,
    customer: {
      firstName: "Alex",
      lastName: "Morgan",
      email: "alex.morgan@example.com",
      phone: "+17205550111",
    },
    booking: {
      status: "pending_payment",
      venueSlug: "red-rocks-amphitheatre",
      productSlug: "suv",
      date: "2027-06-15",
      quantity: 1,
      squareOrderId: "sq_server_order_499",
    },
    payment: {
      status: "unpaid",
      provider: "square",
      totalDue: 499,
      squareOrderId: "sq_server_order_499",
    },
    pickup: { address: "1550 Court Pl, Denver, CO 80202" },
    rezdyBookingPayload: { option: "suv", date: "2027-06-15", qty: 1 },
  });

  // 1. Unknown order ID -> 404 (cannot forge payment with arbitrary totalDue)
  const missingOrderRes = await postPrivatePayRoute(
    new Request("https://www.partyatredrocks.com/api/private/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internalOrderId: "ord_nonexistent_999",
        sourceId: "cnon:card-nonce-ok",
        totalDue: 0.01,
      }),
    }),
  );
  assert.equal(missingOrderRes.status, 404);

  // 2. Missing or wrong bookingToken -> 403
  const missingTokenRes = await postPrivatePayRoute(
    new Request("https://www.partyatredrocks.com/api/private/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internalOrderId: savedOrder.internalOrderId,
        sourceId: "cnon:card-nonce-ok",
        totalDue: 0.01,
      }),
    }),
  );
  assert.equal(missingTokenRes.status, 403);

  const wrongTokenRes = await postPrivatePayRoute(
    new Request("https://www.partyatredrocks.com/api/private/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internalOrderId: savedOrder.internalOrderId,
        bookingToken: "wrong-token-value",
        sourceId: "cnon:card-nonce-ok",
        totalDue: 0.01,
      }),
    }),
  );
  assert.equal(wrongTokenRes.status, 403);

  // 3. Mismatched client squareOrderId -> 400
  const mismatchedSquareOrderRes = await postPrivatePayRoute(
    new Request("https://www.partyatredrocks.com/api/private/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internalOrderId: savedOrder.internalOrderId,
        bookingToken: savedOrder.bookingToken,
        squareOrderId: "sq_attacker_override",
        sourceId: "cnon:card-nonce-ok",
        totalDue: 0.01,
      }),
    }),
  );
  assert.equal(mismatchedSquareOrderRes.status, 400);
  assert.equal(capturedSquarePaymentBodies.length, 0);

  // 4. Valid order + valid bookingToken + malicious totalDue: 0.01 MUST charge server total ($499.00 = 49900 cents)
  const payRes = await postPrivatePayRoute(
    new Request("https://www.partyatredrocks.com/api/private/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internalOrderId: savedOrder.internalOrderId,
        bookingToken: savedOrder.bookingToken,
        sourceId: "cnon:card-nonce-ok",
        totalDue: 0.01,
      }),
    }),
  );
  assert.equal(payRes.status, 200);
  assert.equal(capturedSquarePaymentBodies.length, 1);

  const amountMoney = capturedSquarePaymentBodies[0]?.amount_money as { amount?: number; currency?: string };
  assert.equal(amountMoney?.amount, 49900, "Square charge MUST use server-authoritative $499.00 (49900 cents), never client totalDue");
  assert.equal(amountMoney?.currency, "USD");
  assert.equal(capturedSquarePaymentBodies[0]?.order_id, "sq_server_order_499");

  const updated = await getInternalOrderByPublicToken(savedOrder.bookingToken!);
  assert.equal(updated?.payment?.totalPaid, 499);
  assert.equal(updated?.payment?.status, "paid");
});

test("P0-3: Cron cleanup-guides, cron sync, publish, and gemini-content routes fail closed without valid Bearer auth", async (t) => {
  const envKeys = ["CRON_SECRET", "PARR_SECRET", "GEMINI_API_KEY"];
  const snap = snapshotEnv(envKeys);

  t.after(() => {
    restoreEnv(snap);
  });

  // Scenario A: Secrets completely UNSET -> all 4 routes MUST fail closed with 401
  delete process.env.CRON_SECRET;
  delete process.env.PARR_SECRET;
  delete process.env.GEMINI_API_KEY;

  const cleanupUnset = await getCleanupGuidesRoute(
    new Request("https://www.partyatredrocks.com/api/cron/cleanup-guides"),
  );
  assert.equal(cleanupUnset.status, 401);
  assert.equal(cleanupUnset.headers.get("cache-control"), "no-store, max-age=0");

  const syncUnset = await getCronSyncRoute(
    new Request("https://www.partyatredrocks.com/api/cron/sync?dry=1"),
  );
  assert.equal(syncUnset.status, 401);
  assert.equal(syncUnset.headers.get("cache-control"), "no-store, max-age=0");

  // Regression: Bearer undefined must NEVER pass when PARR_SECRET is unset
  const publishBearerUndefined = await postPublishRoute(
    new Request("https://www.partyatredrocks.com/api/publish", {
      method: "POST",
      headers: {
        authorization: "Bearer undefined",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ slug: "../../pwn", title: "x", body: "y" }),
    }),
  );
  assert.equal(publishBearerUndefined.status, 401);

  const geminiUnset = await postGeminiContentRoute(
    new Request("https://www.partyatredrocks.com/api/gemini-content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ artistName: "Sublime", venue: "Red Rocks" }),
    }),
  );
  assert.equal(geminiUnset.status, 401);

  // Scenario B: Secrets configured -> query-string ?secret= and wrong Bearer MUST still fail with 401
  process.env.CRON_SECRET = "cron-super-secret-value-2027";
  process.env.PARR_SECRET = "parr-super-secret-value-2027";

  const syncQueryBypass = await getCronSyncRoute(
    new Request(
      "https://www.partyatredrocks.com/api/cron/sync?dry=1&secret=cron-super-secret-value-2027",
    ),
  );
  assert.equal(syncQueryBypass.status, 401, "Query-string ?secret= must be rejected");

  const cleanupWrongBearer = await getCleanupGuidesRoute(
    new Request("https://www.partyatredrocks.com/api/cron/cleanup-guides", {
      headers: { authorization: "Bearer wrong-cron-secret" },
    }),
  );
  assert.equal(cleanupWrongBearer.status, 401);

  const geminiWrongBearer = await postGeminiContentRoute(
    new Request("https://www.partyatredrocks.com/api/gemini-content", {
      method: "POST",
      headers: {
        authorization: "Bearer wrong-parr-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ artistName: "Sublime", venue: "Red Rocks" }),
    }),
  );
  assert.equal(geminiWrongBearer.status, 401);

  // Scenario C: /api/publish stays permanently disabled (410) even with valid Bearer, never writing to disk
  const publishAuthed = await postPublishRoute(
    new Request("https://www.partyatredrocks.com/api/publish", {
      method: "POST",
      headers: {
        authorization: "Bearer parr-super-secret-value-2027",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ slug: "../../pwn", title: "Test", body: "<script />" }),
    }),
  );
  assert.equal(publishAuthed.status, 410);

  // Scenario D: /api/gemini-content fails closed with 503 if GEMINI_API_KEY is unset and 400 on invalid input
  const geminiNoKey = await postGeminiContentRoute(
    new Request("https://www.partyatredrocks.com/api/gemini-content", {
      method: "POST",
      headers: {
        authorization: "Bearer parr-super-secret-value-2027",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ artistName: "Sublime", venue: "Red Rocks" }),
    }),
  );
  assert.equal(geminiNoKey.status, 503);

  process.env.GEMINI_API_KEY = "test-gemini-key-unused";
  const geminiOversized = await postGeminiContentRoute(
    new Request("https://www.partyatredrocks.com/api/gemini-content", {
      method: "POST",
      headers: {
        authorization: "Bearer parr-super-secret-value-2027",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ artistName: "A".repeat(121), venue: "Red Rocks" }),
    }),
  );
  assert.equal(geminiOversized.status, 400);
});

test("P0-4: Production summary availability ignores qa_sold_out and native checkout gates qa_sold_out to preview hosts", async (t) => {
  const envKeys = [
    "NODE_ENV",
    "VERCEL",
    "VERCEL_ENV",
    "PARR_NATIVE_REZDY_CHECKOUT_ENABLED",
    "PARR_SECRET",
    "BLOB_READ_WRITE_TOKEN",
    "REZDY_API_KEY",
  ];
  const snap = snapshotEnv(envKeys);

  // Verify source-level production gating in both availability route and checkout client
  const availRouteSrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/rezdy/availability/route.ts"),
    "utf8",
  );
  assert.match(availRouteSrc, /const allowQaOverrides = isPreviewOrDevEnvironment\(\);/);

  const checkoutSrc = fs.readFileSync(
    path.join(process.cwd(), "components/booking/rezdy/ParrNativeRezdyCheckout.tsx"),
    "utf8",
  );
  assert.match(checkoutSrc, /const isPreviewHost =/);
  assert.match(checkoutSrc, /isPreviewHost && typeof window !== "undefined"/);

  // Live handler test: in VERCEL_ENV=production, summary mode MUST ignore ?qa_sold_out=both
  // Even when inventory lookup requires private blob token (503) or succeeds, verify qa_sold_out is never forced in prod.
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "production";
  process.env.PARR_NATIVE_REZDY_CHECKOUT_ENABLED = "true";
  delete process.env.PARR_SECRET;
  delete process.env.BLOB_READ_WRITE_TOKEN;

  t.after(() => {
    restoreEnv(snap);
  });

  // In production with missing secrets, summary mode must fail closed with 503 rather than returning forced qa_sold_out=true
  const prodRes = await getRezdyAvailabilityRoute(
    new Request(
      "https://www.partyatredrocks.com/api/rezdy/availability?date=2027-04-17&qa_sold_out=both",
    ),
  );
  assert.equal(prodRes.status, 503);
});
