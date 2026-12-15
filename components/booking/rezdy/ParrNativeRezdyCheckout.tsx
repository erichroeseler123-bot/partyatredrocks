"use client";

import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Search,
  Users,
  X,
} from "lucide-react";
import { PARR_2027_OPTION_B_PRICING_AUTHORITY } from "@/lib/pricing";
import {
  formatFullShowDate,
  resolveInitialRedRocksShow,
  resolveRedRocksDateSelection,
  searchRedRocksShows,
  type CanonicalRedRocksBookingShow,
} from "@/lib/shows/redRocksBookingCatalog";
import { RezdyBookingEmbed } from "./RezdyBookingEmbed";
import { RedRocksCalendarPicker } from "@/components/booking/RedRocksCalendarPicker";

type VehicleSlug = "suv" | "van";

type Props = {
  vehicleSlug: VehicleSlug;
  shortVehicleLabel: string;
  basePriceUsd: number;
  expectedBookingFeeUsd: number;
  expectedTotalChargedUsd: number;
  maxPartySize: number;
  initialDate?: string | null;
  initialArtist?: string | null;
  initialShowId?: string | null;
  initialPartySize?: number | null;
  catalog?: CanonicalRedRocksBookingShow[];
  todayDateKey?: string;
  allowVehicleSwitch?: boolean;
  rezdyPublishableKey: string | null;
  allowClassicFallback?: boolean;
  fallbackEmbedProps: {
    page: string;
    surface: string;
    title: string;
    subtitle: string;
    productId: string;
    productName: string;
    rezdyUrl: string;
    eventMeta?: Record<string, string>;
  };
};

type StripeCardElement = {
  mount: (el: HTMLElement | string) => void;
  destroy?: () => void;
};
type StripeInstance = {
  elements: (opts?: Record<string, unknown>) => {
    create: (type: "card", opts?: Record<string, unknown>) => StripeCardElement;
  };
  createToken: (
    element: StripeCardElement,
    data?: { name?: string; email?: string }
  ) => Promise<{ token?: { id: string }; error?: { message?: string } }>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeInstance;
  }
}

type AvailabilitySession = {
  sessionId: string;
  startTimeLocal: string;
  endTimeLocal: string | null;
  seatsAvailable: number;
  optionLabel: string;
  optionPrice: number;
  maxQuantity: number;
};

type VehicleAvailabilitySummary = {
  available: boolean;
  soldOut: boolean;
  availableCount?: number;
  statusMessage?: string;
};

type QuoteState = {
  totalDue: number;
  itemAmount: number;
  bookingFeeUsd: number;
  bookingFeeLabel: string;
  quoteParityPassed: boolean;
  blockedMessage: string | null;
};

type ConfirmationSummary = {
  orderNumber: string;
  status: string;
  productName: string;
  startTimeLocal: string;
  partySize: string | null;
  pickupAddress: string | null;
  totalPaid: number;
  concertTitle?: string | null;
};

const MONTH_SHORT_LABELS: Record<string, string> = {
  "03": "Mar",
  "04": "Apr",
  "05": "May",
  "06": "Jun",
  "07": "Jul",
  "08": "Aug",
  "09": "Sep",
  "10": "Oct",
  "11": "Nov",
};

function createClientIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `parr-chk-${crypto.randomUUID()}`;
  }
  return `parr-chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function getFallbackDenverDateKey(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Denver",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function buildAutoTripNotes(show: CanonicalRedRocksBookingShow | null, fallbackArtist?: string | null): string {
  if (show) {
    return `Concert: ${show.title} (${show.dateKey})`;
  }
  if (fallbackArtist?.trim()) {
    return `Artist / Event: ${fallbackArtist.trim()}`;
  }
  return "";
}

export function ParrNativeRezdyCheckout({
  vehicleSlug,
  shortVehicleLabel,
  basePriceUsd,
  expectedBookingFeeUsd,
  expectedTotalChargedUsd,
  maxPartySize,
  initialDate,
  initialArtist,
  initialShowId,
  initialPartySize,
  catalog = [],
  todayDateKey,
  allowVehicleSwitch = true,
  rezdyPublishableKey,
  allowClassicFallback = true,
  fallbackEmbedProps,
}: Props) {
  const effectiveTodayKey = useMemo(
    () => (todayDateKey && /^\d{4}-\d{2}-\d{2}$/.test(todayDateKey) ? todayDateKey : getFallbackDenverDateKey()),
    [todayDateKey]
  );

  const initialResolution = useMemo(
    () =>
      catalog.length > 0
        ? resolveInitialRedRocksShow(
            { showId: initialShowId, dateKey: initialDate, artist: initialArtist },
            catalog,
            effectiveTodayKey
          )
        : null,
    [catalog, effectiveTodayKey, initialArtist, initialDate, initialShowId]
  );

  const initialMatchedShow = useMemo<CanonicalRedRocksBookingShow | null>(() => {
    if (!initialResolution) return null;
    if (initialResolution.kind === "single_future_show" || initialResolution.kind === "past_show") {
      return initialResolution.show;
    }
    return null;
  }, [initialResolution]);

  const initialResolvedDate = useMemo(() => {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) return initialDate;
    if (initialMatchedShow) return initialMatchedShow.dateKey;
    return "";
  }, [initialDate, initialMatchedShow]);

  const [useFallbackWidget, setUseFallbackWidget] = useState(false);
  const [activeVehicle, setActiveVehicle] = useState<VehicleSlug>(vehicleSlug);
  const [selectedDate, setSelectedDate] = useState(initialResolvedDate);
  const [selectedShowId, setSelectedShowId] = useState<string>(initialMatchedShow?.id || initialShowId || "");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [pickerExpanded, setPickerExpanded] = useState(!initialResolvedDate);
  const [quickMonth, setQuickMonth] = useState<string>("all");
  const [vehicleSwitchNotice, setVehicleSwitchNotice] = useState<string | null>(null);

  const activeVehicleSpec = useMemo(() => {
    if (activeVehicle === vehicleSlug) {
      return {
        slug: activeVehicle,
        shortLabel: shortVehicleLabel,
        basePriceUsd,
        expectedBookingFeeUsd,
        expectedTotalChargedUsd,
        maxPartySize,
      };
    }
    const auth = PARR_2027_OPTION_B_PRICING_AUTHORITY[activeVehicle];
    return {
      slug: activeVehicle,
      shortLabel: auth.shortLabel,
      basePriceUsd: auth.basePriceUsd,
      expectedBookingFeeUsd: auth.bookingFeeUsd,
      expectedTotalChargedUsd: auth.allInTotalUsd,
      maxPartySize: auth.maxGuests,
    };
  }, [
    activeVehicle,
    basePriceUsd,
    expectedBookingFeeUsd,
    expectedTotalChargedUsd,
    maxPartySize,
    shortVehicleLabel,
    vehicleSlug,
  ]);

  const dateResolution = useMemo(() => {
    if (!selectedDate || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) return null;
    if (catalog.length === 0) {
      if (selectedDate < effectiveTodayKey) {
        return { kind: "past_unlisted_date" as const, dateKey: selectedDate };
      }
      return { kind: "unannounced_date" as const, dateKey: selectedDate };
    }
    return resolveRedRocksDateSelection(selectedDate, catalog, effectiveTodayKey);
  }, [catalog, effectiveTodayKey, selectedDate]);

  const activeShow = useMemo<CanonicalRedRocksBookingShow | null>(() => {
    if (!dateResolution) return null;
    if (dateResolution.kind === "single_future_show" || dateResolution.kind === "past_show") {
      return dateResolution.show;
    }
    if (dateResolution.kind === "multiple_shows") {
      return dateResolution.shows.find((s) => s.id === selectedShowId) || null;
    }
    return null;
  }, [dateResolution, selectedShowId]);

  const isBlockedPastDate =
    dateResolution?.kind === "past_show" || dateResolution?.kind === "past_unlisted_date";
  const needsShowDisambiguation = dateResolution?.kind === "multiple_shows" && !activeShow;

  const upcomingCatalog = useMemo(
    () => catalog.filter((s) => !s.isPastShow).sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    [catalog]
  );

  const availableMonths = useMemo(() => {
    const months = Array.from(new Set(upcomingCatalog.map((s) => s.dateKey.slice(5, 7)))).sort();
    return months;
  }, [upcomingCatalog]);

  const quickShows = useMemo(() => {
    const filtered =
      quickMonth === "all"
        ? upcomingCatalog
        : upcomingCatalog.filter((s) => s.dateKey.slice(5, 7) === quickMonth);
    return filtered.slice(0, 8);
  }, [quickMonth, upcomingCatalog]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim() || catalog.length === 0) return [];
    return searchRedRocksShows(searchQuery, catalog, 8);
  }, [catalog, searchQuery]);

  const [availState, setAvailState] = useState<"idle" | "loading" | "available" | "sold_out" | "error">(
    initialResolvedDate && !isBlockedPastDate ? "loading" : "idle"
  );
  const [session, setSession] = useState<AvailabilitySession | null>(null);
  const [quote, setQuote] = useState<QuoteState | null>(null);
  const [availError, setAvailError] = useState<string | null>(null);
  const [vehicleSummary, setVehicleSummary] = useState<
    Record<VehicleSlug, VehicleAvailabilitySummary | null>
  >({ suv: null, van: null });

  const defaultPartySize =
    typeof initialPartySize === "number" && initialPartySize >= 1 && initialPartySize <= 10
      ? Math.min(initialPartySize, allowVehicleSwitch ? 10 : activeVehicleSpec.maxPartySize)
      : Math.min(4, activeVehicleSpec.maxPartySize);

  const [partySize, setPartySize] = useState<number>(defaultPartySize);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [tripNotes, setTripNotes] = useState(() =>
    buildAutoTripNotes(initialMatchedShow, initialArtist)
  );
  const tripNotesTouchedRef = useRef<boolean>(false);

  const [stripeLoaded, setStripeLoaded] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean(window.Stripe)
  );
  const [submitStatus, setSubmitStatus] = useState<"idle" | "submitting" | "confirmed">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationSummary | null>(null);

  // Stable idempotency key per selected date + vehicle so retries never double-charge
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey());
  const inFlightLockRef = useRef<boolean>(false);
  const availabilityRequestRef = useRef(0);
  const cardMountRef = useRef<HTMLDivElement | null>(null);
  const stripeRef = useRef<StripeInstance | null>(null);
  const cardElementRef = useRef<StripeCardElement | null>(null);

  // If initial party size > 6 while vehicleSwitch is enabled, auto-upgrade to van
  useEffect(() => {
    if (allowVehicleSwitch && partySize > 6 && activeVehicle === "suv") {
      setActiveVehicle("van");
    }
  }, [allowVehicleSwitch, partySize, activeVehicle]);

  // Keep tripNotes automatically synced with matched show until the rider edits notes manually
  useEffect(() => {
    if (tripNotesTouchedRef.current) return;
    if (activeShow && !activeShow.isPastShow) {
      setTripNotes(`Concert: ${activeShow.title} (${activeShow.dateKey})`);
    } else if (!selectedDate) {
      setTripNotes(initialArtist ? `Artist / Event: ${initialArtist}` : "");
    }
  }, [activeShow, initialArtist, selectedDate]);

  // Keep URL cleanly in sync with selected vehicle, date, show, artist, and partySize without page reload
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const nextPath = url.pathname.replace(
        /\/book\/red-rocks-amphitheatre\/private\/(suv|van)$/,
        `/book/red-rocks-amphitheatre/private/${activeVehicle}`
      );
      url.pathname = nextPath;

      if (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
        url.searchParams.set("date", selectedDate);
      } else {
        url.searchParams.delete("date");
      }

      if (activeShow && !activeShow.isPastShow) {
        url.searchParams.set("show", activeShow.id);
        url.searchParams.set("artist", activeShow.title);
      } else if (!selectedDate) {
        url.searchParams.delete("show");
      } else {
        url.searchParams.delete("show");
      }

      url.searchParams.set("partySize", String(partySize));
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API restrictions in embedded contexts
    }
  }, [activeVehicle, activeShow, partySize, selectedDate]);

  const partyOptions = useMemo(
    () => Array.from({ length: allowVehicleSwitch ? 10 : activeVehicleSpec.maxPartySize }, (_, i) => i + 1),
    [activeVehicleSpec.maxPartySize, allowVehicleSwitch]
  );

  const handleSelectShow = useCallback((show: CanonicalRedRocksBookingShow) => {
    setSelectedDate(show.dateKey);
    setSelectedShowId(show.id);
    setSearchQuery("");
    setSearchOpen(false);
    setPickerExpanded(false);
    setSubmitError(null);
  }, []);

  const handleDateInputChange = useCallback((nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedShowId("");
    setSubmitError(null);
  }, []);

  const handleVehicleSwitch = useCallback(
    (nextVehicle: VehicleSlug, reason?: string) => {
      if (!allowVehicleSwitch || nextVehicle === activeVehicle) return;
      setActiveVehicle(nextVehicle);
      setSubmitError(null);
      if (nextVehicle === "suv" && partySize > 6) {
        setPartySize(6);
        setVehicleSwitchNotice(reason || "Adjusted party size to 6 guests (Private Suburban maximum).");
      } else {
        setVehicleSwitchNotice(reason || null);
      }
    },
    [activeVehicle, allowVehicleSwitch, partySize]
  );

  const handlePartySizeChange = useCallback(
    (nextSize: number) => {
      setPartySize(nextSize);
      if (allowVehicleSwitch && nextSize > 6 && activeVehicle === "suv") {
        setActiveVehicle("van");
        setVehicleSwitchNotice(`Automatically switched to Private Van for ${nextSize} guests (up to 10).`);
      } else if (nextSize <= 6 && vehicleSwitchNotice) {
        setVehicleSwitchNotice(null);
      }
    },
    [activeVehicle, allowVehicleSwitch, vehicleSwitchNotice]
  );

  const loadAvailabilityAndQuote = useCallback(
    async (dateKey: string, vehicle: VehicleSlug, showId?: string | null) => {
      const requestId = ++availabilityRequestRef.current;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey < effectiveTodayKey) {
        setAvailState("idle");
        setSession(null);
        setQuote(null);
        setVehicleSummary({ suv: null, van: null });
        return;
      }
      setAvailState("loading");
      setAvailError(null);
      setSession(null);
      setQuote(null);
      idempotencyKeyRef.current = createClientIdempotencyKey();

      try {
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        const isPreviewHost =
          host.includes("vercel.app") || host === "localhost" || host === "127.0.0.1";
        const qaSoldOut =
          isPreviewHost && typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("qa_sold_out")
            : null;

        const activeQs = new URLSearchParams({
          vehicle,
          date: dateKey,
        });
        const summaryQs = new URLSearchParams({
          date: dateKey,
        });
        if (showId) {
          activeQs.set("show", showId);
          summaryQs.set("show", showId);
        }
        if (qaSoldOut) {
          activeQs.set("qa_sold_out", qaSoldOut);
          summaryQs.set("qa_sold_out", qaSoldOut);
        }

        const [res, summaryRes] = await Promise.all([
          fetch(`/api/rezdy/availability?${activeQs.toString()}`, { cache: "no-store" }),
          allowVehicleSwitch
            ? fetch(`/api/rezdy/availability?${summaryQs.toString()}`, { cache: "no-store" }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (summaryRes && summaryRes.ok) {
          const summaryData = await summaryRes.json().catch(() => null);
          if (requestId === availabilityRequestRef.current && summaryData?.ok && summaryData.vehicles) {
            setVehicleSummary({
              suv: summaryData.vehicles.suv ?? null,
              van: summaryData.vehicles.van ?? null,
            });
          }
        }

        const data = await res.json();
        if (requestId !== availabilityRequestRef.current) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Unable to check availability.");
        }
        if (!data.available || !data.session) {
          setAvailState("sold_out");
          return;
        }

        const sess = data.session as AvailabilitySession;
        setSession(sess);

        const qRes = await fetch("/api/rezdy/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vehicleSlug: vehicle,
            startTimeLocal: sess.startTimeLocal,
            optionLabel: sess.optionLabel,
            vehicleQuantity: 1,
          }),
        });
        const qData = await qRes.json();
        if (requestId !== availabilityRequestRef.current) return;
        if (!qRes.ok || !qData.ok) {
          throw new Error(qData.message || qData.error || "Unable to verify vehicle quote.");
        }

        setQuote({
          totalDue: Number(qData.totalDue),
          itemAmount: Number(qData.itemAmount),
          bookingFeeUsd: Number(qData.bookingFeeUsd),
          bookingFeeLabel: String(qData.bookingFeeLabel || "Booking fee (4%)"),
          quoteParityPassed: Boolean(qData.quoteParityPassed),
          blockedMessage: qData.blockedMessage ?? null,
        });
        setAvailState("available");
      } catch (err) {
        if (requestId !== availabilityRequestRef.current) return;
        setAvailState("error");
        setAvailError(err instanceof Error ? err.message : "Could not check vehicle availability.");
      }
    },
    [allowVehicleSwitch, effectiveTodayKey]
  );

  useEffect(() => {
    if (isBlockedPastDate || needsShowDisambiguation) {
      availabilityRequestRef.current += 1;
      setAvailState("idle");
      setSession(null);
      setQuote(null);
      setAvailError(null);
      if (isBlockedPastDate) {
        setVehicleSummary({ suv: null, van: null });
      }
      return;
    }
    if (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      void loadAvailabilityAndQuote(selectedDate, activeVehicle, activeShow?.id ?? null);
    } else {
      availabilityRequestRef.current += 1;
      setAvailState("idle");
      setSession(null);
      setQuote(null);
      setVehicleSummary({ suv: null, van: null });
    }
  }, [
    selectedDate,
    activeVehicle,
    activeShow?.id,
    isBlockedPastDate,
    needsShowDisambiguation,
    loadAvailabilityAndQuote,
  ]);

  useEffect(() => {
    if (
      !rezdyPublishableKey ||
      !stripeLoaded ||
      availState !== "available" ||
      !quote?.quoteParityPassed ||
      !cardMountRef.current ||
      !window.Stripe
    ) {
      return;
    }

    if (!stripeRef.current) {
      stripeRef.current = window.Stripe(rezdyPublishableKey);
    }
    const elements = stripeRef.current.elements();
    const card = elements.create("card", {
      style: {
        base: {
          color: "#ffffff",
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "16px",
          "::placeholder": { color: "rgba(255,255,255,0.45)" },
        },
      },
    });
    card.mount(cardMountRef.current);
    cardElementRef.current = card;

    return () => {
      card.destroy?.();
      cardElementRef.current = null;
    };
  }, [rezdyPublishableKey, stripeLoaded, availState, quote?.quoteParityPassed]);

  if (useFallbackWidget && allowClassicFallback) {
    return (
      <div>
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/14 bg-white/5 px-4 py-3 text-xs text-white/80">
          <span>Showing classic Rezdy booking widget fallback.</span>
          <button
            type="button"
            onClick={() => setUseFallbackWidget(false)}
            className="font-bold text-[#ffb07c] underline hover:text-white"
          >
            Return to Native Preview Checkout
          </button>
        </div>
        <RezdyBookingEmbed {...fallbackEmbedProps} />
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightLockRef.current || submitStatus === "submitting") return;
    if (isBlockedPastDate || needsShowDisambiguation) return;
    if (!session || !quote?.quoteParityPassed || session.startTimeLocal.slice(0, 10) !== selectedDate) return;

    if (!stripeRef.current || !cardElementRef.current) {
      setSubmitError(
        "Secure payment tokenizer is not ready yet. Please wait a moment or switch to the classic booking widget."
      );
      return;
    }

    inFlightLockRef.current = true;
    setSubmitStatus("submitting");
    setSubmitError(null);

    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const tokRes = await stripeRef.current.createToken(cardElementRef.current, {
        name: fullName,
        email: email.trim(),
      });

      if (tokRes.error || !tokRes.token?.id) {
        setSubmitError(tokRes.error?.message || "Please check your card details and try again.");
        setSubmitStatus("idle");
        inFlightLockRef.current = false;
        return;
      }

      const bookRes = await fetch("/api/rezdy/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleSlug: activeVehicle,
          showId: activeShow?.id,
          sessionId: session.sessionId,
          startTimeLocal: session.startTimeLocal,
          optionLabel: session.optionLabel,
          vehicleQuantity: 1,
          partySize,
          firstName,
          lastName,
          email,
          phone,
          pickupAddress,
          concertAndTripNotes: tripNotes,
          cardToken: tokRes.token.id,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      const bookData = await bookRes.json();
      if (!bookRes.ok || !bookData.ok) {
        if (bookData.code === "SOLD_OUT" || bookData.code === "RECONCILIATION_BLOCKED") {
          setAvailState("sold_out");
          setSession(null);
          setSubmitError("Not available for this show.");
        } else {
          setSubmitError(
            bookData.message ||
              "Your payment could not be completed. No booking was finalized—please check your card or switch to the classic widget."
          );
        }
        setSubmitStatus("idle");
        inFlightLockRef.current = false;
        return;
      }

      const confRes = await fetch(
        `/api/rezdy/confirmation?orderNumber=${encodeURIComponent(bookData.orderNumber)}&ref=${encodeURIComponent(bookData.resellerReference)}&sig=${encodeURIComponent(bookData.confirmationSig)}`,
        { cache: "no-store" }
      );
      const confData = await confRes.json();
      if (confRes.ok && confData.ok && confData.confirmation) {
        setConfirmation({
          ...confData.confirmation,
          concertTitle: activeShow?.title ?? null,
        });
      } else {
        setConfirmation({
          orderNumber: bookData.orderNumber,
          status: bookData.status,
          productName: activeVehicleSpec.shortLabel,
          startTimeLocal: session.startTimeLocal,
          partySize: String(partySize),
          pickupAddress,
          totalPaid: bookData.totalPaid,
          concertTitle: activeShow?.title ?? null,
        });
      }
      setSubmitStatus("confirmed");
    } catch {
      setSubmitError(
        "A network interruption occurred. Click submit once more to safely check whether your reservation completed (duplicate charges are blocked automatically)."
      );
      setSubmitStatus("idle");
    } finally {
      inFlightLockRef.current = false;
    }
  }

  const activeBase = quote ? quote.itemAmount : activeVehicleSpec.basePriceUsd;
  const activeFee = quote ? quote.bookingFeeUsd : activeVehicleSpec.expectedBookingFeeUsd;
  const activeTotal = quote ? quote.totalDue : activeVehicleSpec.expectedTotalChargedUsd;
  const otherVehicle: VehicleSlug = activeVehicle === "suv" ? "van" : "suv";
  const otherAuth = PARR_2027_OPTION_B_PRICING_AUTHORITY[otherVehicle];
  const otherVehicleSummary = vehicleSummary[otherVehicle];
  const otherVehicleIsAvailable = Boolean(otherVehicleSummary?.available && !otherVehicleSummary.soldOut);

  if (submitStatus === "confirmed" && confirmation) {
    return (
      <section
        data-testid="parr-native-confirmation"
        className="rounded-[28px] border border-emerald-400/35 bg-emerald-500/10 p-6 text-white sm:p-8"
      >
        <div className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
          Reservation Confirmed · Rezdy Order #{confirmation.orderNumber}
        </div>
        <h3 className="mt-2 text-2xl font-black sm:text-3xl">{confirmation.productName}</h3>
        {confirmation.concertTitle ? (
          <p className="mt-1 text-sm font-semibold text-emerald-200">{confirmation.concertTitle}</p>
        ) : null}
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-white/12 bg-black/25 p-3">
            <dt className="text-xs uppercase tracking-wider text-white/60">Service Date</dt>
            <dd className="mt-1 font-bold">{confirmation.startTimeLocal.slice(0, 10)}</dd>
          </div>
          <div className="rounded-xl border border-white/12 bg-black/25 p-3">
            <dt className="text-xs uppercase tracking-wider text-white/60">Vehicle &amp; Party Size</dt>
            <dd className="mt-1 font-bold">1 Private Vehicle · {confirmation.partySize || partySize} Guests</dd>
          </div>
          <div className="rounded-xl border border-white/12 bg-black/25 p-3 sm:col-span-2">
            <dt className="text-xs uppercase tracking-wider text-white/60">Pickup Address</dt>
            <dd className="mt-1 font-bold">{confirmation.pickupAddress || pickupAddress}</dd>
          </div>
          <div className="rounded-xl border border-white/12 bg-black/25 p-3 sm:col-span-2">
            <dt className="text-xs uppercase tracking-wider text-white/60">Total Paid Today</dt>
            <dd className="mt-1 text-lg font-black text-emerald-200">${confirmation.totalPaid.toFixed(2)} USD</dd>
          </div>
        </dl>
      </section>
    );
  }

  return (
    <section
      data-testid="parr-native-rezdy-checkout"
      className="rounded-[28px] border border-white/12 bg-[#0d162c] p-5 text-white shadow-2xl sm:p-7"
    >
      {rezdyPublishableKey ? (
        <Script
          src="https://js.stripe.com/v3/"
          strategy="afterInteractive"
          onLoad={() => setStripeLoaded(true)}
        />
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#ffb07c]">
            Reserve Your Private Ride · 1 Dedicated Vehicle
          </div>
          <h3 className="mt-1 text-2xl font-black text-white sm:text-3xl">
            ${activeTotal.toFixed(2)} Total — {activeVehicleSpec.shortLabel}
          </h3>
          <p className="mt-1 text-xs text-white/75">
            Includes ${activeBase.toFixed(2)} vehicle rate + ${activeFee.toFixed(2)} Booking fee (4%)
          </p>
        </div>
        {allowClassicFallback ? (
          <button
            type="button"
            data-testid="switch-to-classic-widget-btn"
            onClick={() => setUseFallbackWidget(true)}
            className="rounded-full border border-white/20 bg-white/8 px-4 py-2 text-xs font-bold text-white/85 transition hover:bg-white/15"
          >
            Use Classic Rezdy Widget Fallback
          </button>
        ) : null}
      </div>

      {/* Upfront itemized breakdown visible immediately before selecting a date or entering payment */}
      <div
        data-testid="parr-upfront-price-breakdown"
        className="mt-4 rounded-2xl border border-white/16 bg-black/35 p-4"
      >
        <div className="text-xl font-black text-[#ffb07c] sm:text-2xl">
          Total charged today: ${activeTotal.toFixed(2)}
        </div>
        <div className="mt-1.5 space-y-0.5 text-sm text-white/85">
          <div>
            {activeVehicleSpec.shortLabel}: ${activeBase.toFixed(2)}
          </div>
          <div>Booking fee (4%): ${activeFee.toFixed(2)}</div>
        </div>
        <div className="mt-2 border-t border-white/12 pt-2 text-xs text-white/70">
          Your complete total is shown before payment.
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-[#8fd0ff]/25 bg-[#8fd0ff]/10 px-4 py-3 text-xs leading-5 text-white/88">
        <strong>Single-Vehicle Checkout:</strong> Reserves <strong>1 private vehicle</strong> (up to{" "}
        {activeVehicleSpec.maxPartySize} passengers) with Upper North Lot tailgating chairs, cooler, speaker,
        ice, and waiting driver. Need 2+ vehicles or 11+ passengers?{" "}
        <Link href="/red-rocks/group-transportation" className="font-bold text-[#ffb07c] underline hover:text-white">
          Request Multi-Vehicle Group Transportation →
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {/* STEP 1: CONCERT-AWARE DATE & ARTIST SELECTOR */}
        <div
          data-testid="checkout-concert-selector"
          className="rounded-2xl border border-white/12 bg-black/25 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#8fd0ff]">
                Step 1 · Select Your Red Rocks Concert Night
              </div>
              <p className="mt-0.5 text-xs text-white/65">
                Pick a date or search any verified 2027 Red Rocks artist — availability and trip notes sync automatically.
              </p>
            </div>
            {upcomingCatalog.length > 0 && selectedDate ? (
              <button
                type="button"
                onClick={() => setPickerExpanded((prev) => !prev)}
                className="rounded-full border border-white/20 bg-white/8 px-3 py-1.5 text-[11px] font-bold text-white/85 transition hover:border-[#ffb07c] hover:text-white"
              >
                {pickerExpanded ? "Hide Concert Browser" : "Change Show"}
              </button>
            ) : null}
          </div>

          {/* Live matched concert card */}
          {activeShow && !isBlockedPastDate ? (
            <div
              data-testid="checkout-matched-concert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified Red Rocks Concert Matched
                </div>
                <div className="mt-1 text-lg font-black text-white sm:text-xl">{activeShow.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-white/80">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-[#ffb07c]" />
                    {activeShow.fullDateLabel}
                  </span>
                  {activeShow.startTimeLabel ? <span>{activeShow.startTimeLabel}</span> : null}
                  {activeShow.supportLabel ? (
                    <span className="text-white/65">
                      w/ {activeShow.supportLabel}
                    </span>
                  ) : null}
                </div>
              </div>
              <Link
                href={activeShow.showHref}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white no-underline transition hover:border-[#ffb07c] hover:bg-white/16"
              >
                Show Guide
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}

          {/* Multiple shows on the same date disambiguation */}
          {dateResolution?.kind === "multiple_shows" && !activeShow ? (
            <div className="mt-4 rounded-2xl border border-[#8fd0ff]/35 bg-[#8fd0ff]/10 p-4">
              <div className="text-xs font-black uppercase tracking-[0.18em] text-[#8fd0ff]">
                Multiple Concerts Listed on {formatFullShowDate(selectedDate)}
              </div>
              <p className="mt-1 text-xs text-white/80">
                Choose your concert below so your driver dispatch notes and schedule match the right show:
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {dateResolution.shows.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectShow(s)}
                    className="rounded-xl border border-white/18 bg-black/35 p-3 text-left transition hover:border-[#ffb07c] hover:bg-white/10"
                  >
                    <div className="text-sm font-black text-white">{s.title}</div>
                    <div className="mt-0.5 text-xs text-white/65">{s.startTimeLabel || s.dateLabel}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Past date / completed show guardrail */}
          {isBlockedPastDate ? (
            <div
              data-testid="checkout-past-date-banner"
              role="status"
              className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-500/12 p-4 text-sm text-amber-100"
            >
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                Completed Concert Date — Cannot Book Past Dates
              </div>
              <p className="mt-1.5 text-xs leading-5 text-white/85">
                {dateResolution?.kind === "past_show"
                  ? `${dateResolution.show.title} on ${dateResolution.show.dateLabel} has already taken place.`
                  : `${formatFullShowDate(selectedDate)} is in the past.`}{" "}
                Select an upcoming 2027 Red Rocks concert below to check live vehicle availability.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {upcomingCatalog[0] ? (
                  <button
                    type="button"
                    onClick={() => handleSelectShow(upcomingCatalog[0])}
                    className="rounded-full bg-[#ff6b3d] px-4 py-2 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:bg-[#ff7f56]"
                  >
                    Jump to Next Show ({upcomingCatalog[0].title})
                  </button>
                ) : null}
                {dateResolution?.kind === "past_show" ? (
                  <Link
                    href={dateResolution.show.showHref}
                    className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white no-underline hover:bg-white/16"
                  >
                    View Historical Show Record →
                  </Link>
                ) : null}
                <Link
                  href="/red-rocks/concerts"
                  className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white no-underline hover:bg-white/16"
                >
                  Browse Full 2027 Schedule
                </Link>
              </div>
            </div>
          ) : null}

          {/* Unannounced future date honest notice (keeps custom dates bookable) */}
          {dateResolution?.kind === "unannounced_date" ? (
            <div className="mt-4 rounded-2xl border border-white/16 bg-white/[0.04] p-3.5 text-xs leading-5 text-white/80">
              <strong className="text-white">Custom / Unannounced Date ({formatFullShowDate(selectedDate)}):</strong>{" "}
              No official Red Rocks concert is listed in our verified 2027 catalog for this date yet. Private vehicle
              reservations remain open if you have a confirmed presale or special event date, or pick a verified concert
              below.
            </div>
          ) : null}

          {/* Date input + Artist Search inputs */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-white/80">
                Concert / Service Date
              </span>
              <div className="mt-2">
                <RedRocksCalendarPicker
                  testId="checkout-date-input"
                  value={selectedDate}
                  catalog={catalog}
                  todayDateKey={effectiveTodayKey}
                  allowPastDates={false}
                  placeholder="Select concert date…"
                  onOpenChange={(open) => {
                    if (open) setSearchOpen(false);
                  }}
                  onChange={handleDateInputChange}
                  onSelectShow={handleSelectShow}
                />
              </div>
            </div>

            {catalog.length > 0 ? (
              <div className="relative">
                <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
                  Search 2027 Red Rocks Artist or Show
                  <div className="relative mt-2">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                    <input
                      type="text"
                      value={searchQuery}
                      placeholder="Type artist (e.g. Sublime, Zeds Dead)…"
                      onFocus={() => setSearchOpen(true)}
                      onChange={(ev) => {
                        setSearchQuery(ev.target.value);
                        setSearchOpen(true);
                      }}
                      className="w-full rounded-xl border border-white/18 bg-black/45 py-2.5 pl-9 pr-8 text-sm font-medium text-white placeholder:text-white/40"
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        aria-label="Clear artist search"
                        onClick={() => {
                          setSearchQuery("");
                          setSearchOpen(false);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </label>

                {searchOpen && searchQuery.trim().length > 0 ? (
                  <div className="absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-2xl border border-white/18 bg-[#0b1326] p-1.5 shadow-2xl">
                    {searchResults.length > 0 ? (
                      searchResults.map((show) => (
                        <button
                          key={show.id}
                          type="button"
                          onClick={() => handleSelectShow(show)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-white">{show.title}</div>
                            <div className="text-[11px] text-white/65">{show.dateLabel}</div>
                          </div>
                          {show.isPastShow ? (
                            <span className="shrink-0 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                              Completed
                            </span>
                          ) : (
                            <span className="shrink-0 text-[11px] font-bold text-[#ffb07c]">Select →</span>
                          )}
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-3 text-xs text-white/65">
                        No verified Red Rocks concert matches &ldquo;{searchQuery}&rdquo;. Pick a date directly or browse{" "}
                        <Link href="/red-rocks/concerts" className="font-bold text-[#ffb07c] underline">
                          all 2027 shows
                        </Link>
                        .
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Quick 2027 Verified Concert Browser */}
          {upcomingCatalog.length > 0 && pickerExpanded ? (
            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-black uppercase tracking-[0.18em] text-white/70">
                  Quick Pick · Verified 2027 Red Rocks Concerts ({upcomingCatalog.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuickMonth("all")}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      quickMonth === "all"
                        ? "bg-[#ff6b3d] text-white"
                        : "border border-white/16 bg-white/5 text-white/75 hover:bg-white/10"
                    }`}
                  >
                    Next Up
                  </button>
                  {availableMonths.map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => setQuickMonth(mm)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                        quickMonth === mm
                          ? "bg-[#ff6b3d] text-white"
                          : "border border-white/16 bg-white/5 text-white/75 hover:bg-white/10"
                      }`}
                    >
                      {MONTH_SHORT_LABELS[mm] || mm}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {quickShows.map((show) => {
                  const isSelected = activeShow?.id === show.id;
                  return (
                    <button
                      key={show.id}
                      type="button"
                      onClick={() => handleSelectShow(show)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                        isSelected
                          ? "border-emerald-400/50 bg-emerald-500/15"
                          : "border-white/12 bg-white/[0.04] hover:border-[#ffb07c]/60 hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold text-white sm:text-sm">{show.title}</div>
                        <div className="mt-0.5 text-[11px] text-white/65">{show.dateLabel}</div>
                      </div>
                      <span className="shrink-0 text-[11px] font-black text-[#ffb07c]">
                        {isSelected ? "Selected" : "Pick"}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 text-right">
                <Link
                  href="/red-rocks/concerts"
                  className="text-xs font-bold text-[#8fd0ff] underline hover:text-white"
                >
                  Browse all {upcomingCatalog.length} verified 2027 concerts →
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {/* STEP 2: PARTY SIZE & LIVE IN-PLACE VEHICLE SWITCHER */}
        <div
          data-testid="checkout-vehicle-switcher"
          className="rounded-2xl border border-white/12 bg-black/25 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#8fd0ff]">
                Step 2 · Choose Party Size &amp; Private Vehicle
              </div>
              <p className="mt-0.5 text-xs text-white/65">
                Switch between Private Suburban and Private Van anytime without losing your concert or trip details.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/80">
              <Users className="h-4 w-4 text-[#ffb07c]" />
              <span>Guests</span>
              <select
                required
                aria-label="Party Size"
                value={partySize}
                onChange={(ev) => handlePartySizeChange(Number(ev.target.value))}
                className="rounded-xl border border-white/18 bg-black/45 px-3 py-2 text-sm font-medium text-white"
              >
                {partyOptions.map((n) => (
                  <option key={n} value={n} className="bg-[#0b1224] text-white">
                    {n} {n === 1 ? "Guest" : "Guests"} (1 Vehicle)
                  </option>
                ))}
              </select>
            </label>
          </div>

          {allowVehicleSwitch ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(["suv", "van"] as const).map((slug) => {
                const auth = PARR_2027_OPTION_B_PRICING_AUTHORITY[slug];
                const isSelected = activeVehicle === slug;
                const summary = vehicleSummary[slug];
                const isTooSmallForParty = slug === "suv" && partySize > 6;

                let statusBadge = "Select date to check";
                let statusTone = "border-white/15 bg-white/5 text-white/65";
                if (selectedDate && !isBlockedPastDate) {
                  if (availState === "loading" && !summary) {
                    statusBadge = "Checking live inventory…";
                    statusTone = "border-[#8fd0ff]/30 bg-[#8fd0ff]/10 text-[#8fd0ff]";
                  } else if (summary?.soldOut) {
                    statusBadge = "Not available";
                    statusTone = "border-amber-400/35 bg-amber-500/12 text-amber-200";
                  } else if (summary?.available) {
                    statusBadge = "Available";
                    statusTone = "border-emerald-400/35 bg-emerald-500/12 text-emerald-200";
                  }
                }

                return (
                  <button
                    key={slug}
                    type="button"
                    data-testid={`checkout-vehicle-card-${slug}`}
                    onClick={() => handleVehicleSwitch(slug)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? "border-[#ff6b3d] bg-[#ff6b3d]/12 ring-1 ring-[#ff6b3d]/60"
                        : "border-white/14 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-black uppercase tracking-wide text-white">
                          {auth.shortLabel}
                        </div>
                        <div className="mt-0.5 text-xs text-white/65">Up to {auth.maxGuests} guests · 1 vehicle</div>
                      </div>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${statusTone}`}>
                        {statusBadge}
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <span className="text-xl font-black text-[#ffb07c]">{auth.allInTotalFormatted} total</span>
                      <span className="text-[11px] font-semibold text-white/65">{auth.itemizedSummary}</span>
                    </div>
                    {isTooSmallForParty ? (
                      <div className="mt-2 text-[11px] text-amber-200">
                        Party of {partySize} requires Private Van (clicking clamps party to 6).
                      </div>
                    ) : isSelected ? (
                      <div className="mt-2 text-[11px] font-bold text-emerald-300">Selected for checkout</div>
                    ) : (
                      <div className="mt-2 text-[11px] font-bold text-white/65">Click to switch vehicle →</div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}

          {vehicleSwitchNotice ? (
            <div className="mt-3 rounded-xl border border-[#8fd0ff]/30 bg-[#8fd0ff]/10 px-3.5 py-2 text-xs text-[#d6eeff]">
              {vehicleSwitchNotice}
            </div>
          ) : null}
        </div>

        {availState === "loading" ? (
          <div className="rounded-xl border border-white/12 bg-white/5 p-4 text-sm text-white/75">
            Checking real-time {activeVehicleSpec.shortLabel} inventory and Rezdy quote for {selectedDate}…
          </div>
        ) : null}

        {availState === "sold_out" ? (
          <div
            data-testid="checkout-sold-out-banner"
            role="status"
            className="rounded-xl border border-amber-400/40 bg-amber-500/15 p-4 text-sm text-amber-100"
          >
            <div className="text-base font-black text-white">Not available for this show.</div>
            <p className="mt-1 text-xs leading-5 text-amber-100/90 sm:text-sm">
              {activeVehicleSpec.shortLabel} inventory is not available for <strong>{selectedDate}</strong>. Select
              another concert date or check whether another private vehicle class is open.
            </p>
            {allowVehicleSwitch && otherVehicleIsAvailable ? (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() =>
                    handleVehicleSwitch(
                      otherVehicle,
                      `Switched to ${otherAuth.shortLabel} (${otherAuth.allInTotalFormatted} total) — available for ${selectedDate}.`
                    )
                  }
                  className="rounded-full bg-[#ff6b3d] px-4 py-2 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:bg-[#ff7f56]"
                >
                  Switch to {otherAuth.shortLabel} ({otherAuth.allInTotalFormatted} total) →
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {availState === "error" && availError ? (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-4 text-sm text-rose-100">
            {availError}{" "}
            {allowClassicFallback ? (
              <button
                type="button"
                onClick={() => setUseFallbackWidget(true)}
                className="font-bold underline"
              >
                Open classic Rezdy widget
              </button>
            ) : (
              <span>Please try again shortly or contact us for help.</span>
            )}
          </div>
        ) : null}

        {availState === "available" && quote && !quote.quoteParityPassed ? (
          <div
            data-testid="quote-parity-hold-banner"
            className="rounded-xl border border-amber-400/40 bg-amber-500/15 p-4 text-sm leading-6 text-amber-100"
          >
            <strong>Quote Parity Hold:</strong> {quote.blockedMessage}
          </div>
        ) : null}

        {availState === "available" && session && quote?.quoteParityPassed && !isBlockedPastDate ? (
          <>
            <div className="border-t border-white/10 pt-5">
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#8fd0ff]">
                Step 3 · Rider Contact, Pickup Address &amp; Secure Payment
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
                First Name
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(ev) => setFirstName(ev.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
                />
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
                Last Name
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(ev) => setLastName(ev.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
                />
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(ev) => setEmail(ev.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
                />
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
                Mobile Phone (Driver Dispatch)
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(ev) => setPhone(ev.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
                />
              </label>
            </div>

            <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
              Exact Pickup Address (Denver / Golden / Morrison Hotel, Airbnb, or Home)
              <input
                type="text"
                required
                placeholder="e.g. The Maven Hotel, 1850 Wazee St, Denver, CO"
                value={pickupAddress}
                onChange={(ev) => setPickupAddress(ev.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
              />
            </label>

            <label className="block text-xs font-bold uppercase tracking-wider text-white/80">
              Concert / Artist &amp; Optional Grocery Stop Notes
              <input
                type="text"
                value={tripNotes}
                onChange={(ev) => {
                  tripNotesTouchedRef.current = true;
                  setTripNotes(ev.target.value);
                }}
                className="mt-1.5 w-full rounded-xl border border-white/18 bg-black/35 px-3.5 py-2.5 text-sm text-white"
              />
            </label>

            <div
              data-testid="parr-prepayment-price-breakdown"
              className="rounded-2xl border border-white/16 bg-black/35 p-4"
            >
              {activeShow ? (
                <div className="mb-2 text-xs font-bold text-emerald-300">
                  {activeShow.title} · {activeShow.dateLabel}
                </div>
              ) : null}
              <div className="text-xl font-black text-[#ffb07c] sm:text-2xl">
                Total charged today: ${quote.totalDue.toFixed(2)}
              </div>
              <div className="mt-1.5 space-y-0.5 text-sm text-white/85">
                <div>
                  {activeVehicleSpec.shortLabel}: ${quote.itemAmount.toFixed(2)}
                </div>
                <div>Booking fee (4%): ${quote.bookingFeeUsd.toFixed(2)}</div>
              </div>
              <p className="mt-2 border-t border-white/12 pt-2 text-xs text-white/75">
                Your complete total is shown before payment. Round-trip private vehicle with Upper North Lot
                tailgating gear and on-site waiting driver. Concert tickets and optional driver gratuity excluded.
              </p>
            </div>

            {!rezdyPublishableKey ? (
              <div
                data-testid="missing-stripe-pk-notice"
                className="rounded-xl border border-amber-400/35 bg-amber-500/12 p-4 text-xs leading-5 text-amber-100"
              >
                Secure payment is temporarily unavailable. Please try again shortly or contact us for help.
              </div>
            ) : (
              <div>
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-white/80">
                  Card Details (Encrypted via RezdyPay / Stripe)
                </div>
                <div
                  ref={cardMountRef}
                  className="rounded-xl border border-white/20 bg-black/45 px-4 py-3.5"
                />
              </div>
            )}

            {submitError ? (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-3.5 text-xs leading-5 text-rose-100">
                {submitError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={
                !rezdyPublishableKey ||
                submitStatus === "submitting" ||
                session?.startTimeLocal.slice(0, 10) !== selectedDate
              }
              className="w-full rounded-full bg-[#ff6b3d] px-6 py-3.5 text-sm font-black uppercase tracking-[0.14em] text-white shadow-lg transition hover:bg-[#ff7f56] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitStatus === "submitting"
                ? "Confirming Reservation…"
                : `Pay $${quote.totalDue.toFixed(2)} & Reserve ${activeVehicleSpec.shortLabel}`}
            </button>
          </>
        ) : null}
      </form>
    </section>
  );
}
