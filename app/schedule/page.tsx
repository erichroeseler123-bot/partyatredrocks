import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CalendarDays, Clock3, PhoneCall } from "lucide-react";
import { ParrShowBookingSelector } from "@/components/booking/ParrShowBookingSelector";
import {
  buildCanonicalRedRocksBookingCatalog,
  getCurrentDenverDateKey,
} from "@/lib/shows/redRocksBookingCatalog";
import {
  getDenverDateKey,
  getEventsCatalog,
  getMultiYearEventsCatalog,
} from "@/lib/events/getCatalog";
import { buildBookingHref } from "@/lib/parrHandoff";
import { ANNOUNCED_RED_ROCKS_2026 } from "@/data/red-rocks-2026-announced";
import { getMultiYearMediaIndex } from "@/lib/media/getMediaIndex";
import { curatedImages } from "@/lib/curatedImages";
import {
  SUBURBAN_ALL_IN_TOTAL_LABEL,
  SUBURBAN_ITEMIZED_LABEL,
  VAN_ALL_IN_TOTAL_LABEL,
  VAN_ITEMIZED_LABEL,
} from "@/lib/rideCatalog";

export const revalidate = 3600;

const SITE = "https://www.partyatredrocks.com";
type CatalogEvent = Awaited<ReturnType<typeof getEventsCatalog>>[number];
type ScheduleEvent = {
  id: string;
  showId: string | null;
  name: string;
  dateKey: string;
  artistNames: string[];
  startAt: string | null;
  startLocal: string | null;
  image: string | null;
  source: "catalog" | "announced";
};

export const metadata: Metadata = {
  title: "Red Rocks Amphitheatre 2026–2027 Concert Schedule & Private Rides",
  description:
    "Red Rocks 2026–2027 concert schedule with month-by-month listings, show pages, and direct private shuttle booking links.",
  robots: {
    index: false,
    follow: true,
  },
  alternates: { canonical: `${SITE}/schedule` },
  openGraph: {
    title: "Red Rocks Amphitheatre 2026–2027 Concert Schedule | Party at Red Rocks Shuttle",
    description:
      "Scan the 2026–2027 Red Rocks concert calendar by month and book private rides for your show night.",
    url: `${SITE}/schedule`,
    type: "website",
  },
};

function toTimeLabel(event: ScheduleEvent) {
  const raw = event.startLocal || event.startAt;
  if (!raw) return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function monthLabel(dateKey: string) {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function dateLabel(dateKey: string) {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function normalizeComparable(value: string | null | undefined) {
  return (value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export default async function SchedulePage() {
  const denverToday = getDenverDateKey();
  const currentYear = Number(denverToday.slice(0, 4));
  const scheduleYears = Array.from(new Set([2026, currentYear, currentYear + 1])).sort((a, b) => a - b);
  const catalogEvents = (await getMultiYearEventsCatalog({ scopes: ["redrocks"], years: scheduleYears }))
    .filter((event) => event.venueId === "red-rocks-amphitheatre")
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.name.localeCompare(b.name);
    });

  const normalizedEventKey = (dateKey: string, name: string) =>
    `${dateKey}::${normalizeComparable(name)}`;

  const mergedByKey = new Map<string, ScheduleEvent>();

  for (const announced of ANNOUNCED_RED_ROCKS_2026) {
    const key = normalizedEventKey(announced.dateKey, announced.name);
    mergedByKey.set(key, {
      id: announced.id,
      showId: null,
      name: announced.name,
      dateKey: announced.dateKey,
      artistNames: [announced.headliner],
      startAt: null,
      startLocal: null,
      image: null,
      source: "announced",
    });
  }

  for (const event of catalogEvents) {
    const key = normalizedEventKey(event.dateKey, event.name);
    mergedByKey.set(key, {
      id: event.id,
      showId: event.id,
      name: event.name,
      dateKey: event.dateKey,
      artistNames: event.artistNames.length ? event.artistNames : [event.name],
      startAt: event.startAt,
      startLocal: event.startLocal,
      image: event.image,
      source: "catalog",
    });
  }

  const todayDateKey = getCurrentDenverDateKey();
  const bookingCatalog = buildCanonicalRedRocksBookingCatalog(todayDateKey);

  const events = Array.from(mergedByKey.values())
    .filter((event) => event.dateKey >= denverToday)
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.name.localeCompare(b.name);
    });

  const mediaIndex = await getMultiYearMediaIndex(scheduleYears);
  const artistMediaMap = Object.fromEntries(
    Object.values(mediaIndex?.artistsById ?? {})
      .filter((row) => row.name)
      .map((row) => [
        normalizeComparable(row.name),
        {
          primary: row.image.primary,
          spotifyImage: row.sources.spotifyImage,
          ticketmasterImage: row.sources.ticketmasterImage,
        },
      ]),
  );

  const grouped = events.reduce<Record<string, ScheduleEvent[]>>((acc, event) => {
    const key = monthLabel(event.dateKey);
    if (!acc[key]) acc[key] = [];
    acc[key].push(event);
    return acc;
  }, {});
  const scheduleSections = Object.entries(grouped).map(([month, monthEvents]) => ({
    month,
    events: monthEvents.map((event) => {
      const support = event.artistNames.slice(1).join(", ") || null;
      const showHref = event.showId ? `/shows/${event.showId}` : "https://www.redrocksonline.com/events/";
      const shuttleHref = buildBookingHref({
        target: "private-option",
        venue: "red-rocks-amphitheatre",
        option: "suv",
        overrides: {
          artist: event.artistNames[0] || event.name,
          date: event.dateKey,
          ...(event.showId ? { show: event.showId, event: event.showId } : {}),
        },
      });
      const primaryArtist = event.artistNames[0] || event.name;
      const eventMedia = event.showId ? mediaIndex?.eventsById?.[event.showId] ?? null : null;
      const primaryArtistId = eventMedia?.artistIds?.[0] ?? null;
      const artistMediaById = primaryArtistId ? mediaIndex?.artistsById?.[primaryArtistId] ?? null : null;
      const artistMediaByName = artistMediaMap[normalizeComparable(primaryArtist)];
      const eventImage = eventMedia?.image?.primary && eventMedia.image.primary !== curatedImages.showFallback
        ? eventMedia.image.primary
        : null;
      const image =
        eventImage ||
        artistMediaById?.image.primary ||
        artistMediaById?.sources.spotifyImage ||
        artistMediaById?.sources.ticketmasterImage ||
        artistMediaByName?.primary ||
        artistMediaByName?.spotifyImage ||
        artistMediaByName?.ticketmasterImage ||
        event.image ||
        curatedImages.showFallback;

      return {
        id: event.id,
        name: event.name,
        dateLabel: dateLabel(event.dateKey),
        timeLabel: toTimeLabel(event),
        support,
        image,
        shuttleHref,
        showHref,
        showLabel: event.showId ? "Open Show Page" : "Official Listing",
        showExternal: !event.showId,
      };
    }),
  }));

  return (
    <main className="brand-page bg-[radial-gradient(circle_at_top,rgba(255,91,46,0.15),transparent_26%),radial-gradient(circle_at_18%_10%,rgba(59,130,246,0.14),transparent_18%),linear-gradient(180deg,#0b0b0f_0%,#0b0b0f_100%)]">
      <section className="mx-auto w-full max-w-[1500px] px-4 pb-20 pt-16 sm:px-6 lg:px-8">
        <section className="relative overflow-hidden rounded-[36px] border border-[var(--brand-orange)]/20 bg-[var(--brand-bg-dark)] shadow-[0_40px_120px_rgba(0,0,0,0.58)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[250px] sm:h-[340px] md:inset-0 md:h-full">
            <Image
              src={curatedImages.scheduleHero}
              alt="Downtown Denver Union Station departure plaza for Red Rocks concert nights"
              fill
              sizes="100vw"
              unoptimized
              className="object-cover object-center"
              priority
            />
            <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(10,18,56,0.54)_0%,rgba(10,18,56,0.28)_44%,rgba(9,9,9,0.48)_100%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(59,130,246,0.08),transparent_30%),radial-gradient(circle_at_bottom_right,rgba(255,91,46,0.05),transparent_24%)]" />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[var(--brand-bg-dark)] md:hidden" />
          </div>

          <div className="relative px-6 py-10 sm:px-8 sm:py-12 lg:px-12 lg:py-14">
            <div className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/12 bg-black/30 px-4 py-3 text-[11px] font-black uppercase tracking-[0.24em] text-[var(--brand-orange)] backdrop-blur">
              <CalendarDays className="h-3.5 w-3.5" />
              Red Rocks 2026–2027
            </div>

            <h1 className="mt-4 max-w-5xl text-[2.5rem] font-black uppercase leading-[0.92] tracking-[-0.05em] text-white sm:text-[4rem] lg:text-[5.2rem]">
              2026–2027 Concert Schedule
              <span className="block text-[var(--brand-orange)]">Book Your Private Ride</span>
            </h1>

            <p className="mt-5 max-w-3xl text-base leading-8 text-white/78 sm:text-lg">
              Browse every announced Red Rocks date, open the show page, and lock transportation in one clean flow.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                href="/red-rocks/concerts"
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#ffb07c]/40 bg-[#ffb07c]/15 px-4 text-[11px] font-black uppercase tracking-[0.16em] text-[#ffb07c] transition hover:bg-[#ffb07c]/25"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                2027 Canonical Concert Calendar →
              </Link>
              <div className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/14 bg-white/7 px-4 text-[11px] font-black uppercase tracking-[0.16em] text-white/88">
                <BadgeCheck className="h-3.5 w-3.5 text-[var(--brand-cyan)]" />
                Secure Booking
              </div>
              <div className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/14 bg-white/7 px-4 text-[11px] font-black uppercase tracking-[0.16em] text-white/88">
                <PhoneCall className="h-3.5 w-3.5 text-[var(--brand-orange)]" />
                Call 720-369-6292
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6">
          <ParrShowBookingSelector
            catalog={bookingCatalog}
            todayDateKey={todayDateKey}
            entrySurface="/schedule"
            mode="navigate"
          />
        </div>

        <div className="brand-card mt-8 rounded-[26px] p-5 sm:p-6">
          <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--brand-orange)]">Schedule Summary</div>
          <p className="mt-2 text-sm leading-6 text-white/82 sm:text-[15px]">
            Showing <span className="font-black text-white">{events.length}</span> upcoming verified Red Rocks concerts.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-white/78">
            <div className="rounded-full border border-white/16 bg-white/6 px-4 py-2">{SUBURBAN_ALL_IN_TOTAL_LABEL} Total Private Suburban ({SUBURBAN_ITEMIZED_LABEL})</div>
            <div className="rounded-full border border-white/16 bg-white/6 px-4 py-2">{VAN_ALL_IN_TOTAL_LABEL} Total Private Van ({VAN_ITEMIZED_LABEL})</div>
            <div className="rounded-full border border-white/16 bg-white/6 px-4 py-2">Guaranteed Return Ride</div>
          </div>
        </div>

        <div className="mt-10 space-y-10">
          {scheduleSections.map((section) => (
            <section key={section.month}>
              <div className="flex items-end justify-between gap-3 border-b border-[var(--brand-orange)]/20 pb-3">
                <h2 className="text-2xl font-black uppercase tracking-[-0.03em] text-white sm:text-3xl">{section.month}</h2>
                <div className="text-[11px] font-black uppercase tracking-[0.18em] text-white/56">
                  {section.events.length} shows
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {section.events.map((event) => (
                  <article
                    key={event.id}
                    className="brand-card overflow-hidden rounded-[24px]"
                  >
                    <div className="relative aspect-[16/10] overflow-hidden border-b border-white/10">
                      <Image
                        src={event.image}
                        alt={`${event.name} schedule image`}
                        fill
                        unoptimized={!event.image.startsWith("/")}
                        className="object-cover"
                        sizes="(min-width: 1280px) 30vw, (min-width: 768px) 48vw, 100vw"
                      />
                      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(9,9,9,0.06),rgba(9,9,9,0.62)_100%)]" />
                    </div>

                    <div className="p-5">
                      <h3 className="text-lg font-black uppercase tracking-[-0.02em] text-white sm:text-[1.35rem]">{event.name}</h3>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm font-semibold text-[var(--brand-cyan)]">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {event.dateLabel}
                        </span>
                        {event.timeLabel ? (
                          <span className="inline-flex items-center gap-1 text-white/72">
                            <Clock3 className="h-3.5 w-3.5" />
                            {event.timeLabel}
                          </span>
                        ) : null}
                      </div>
                      {event.support ? (
                        <p className="mt-3 text-sm leading-6 text-white/72">
                          <span className="font-semibold text-white/82">Support:</span> {event.support}
                        </p>
                      ) : null}

                      <div className="mt-5 space-y-2">
                        <Link
                          href={event.shuttleHref}
                          className="brand-button-primary inline-flex min-h-11 w-full items-center justify-center px-4 text-xs font-black uppercase tracking-[0.16em]"
                        >
                          Book Shuttle
                          <ArrowRight className="ml-2 h-3.5 w-3.5" />
                        </Link>
                        <Link
                          href={event.showHref}
                          target={event.showExternal ? "_blank" : undefined}
                          rel={event.showExternal ? "noreferrer noopener" : undefined}
                          className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/14 bg-white/6 px-4 text-xs font-black uppercase tracking-[0.16em] text-white no-underline transition hover:bg-white/10"
                        >
                          {event.showLabel}
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="brand-card mt-12 rounded-2xl p-5 text-sm leading-6 text-white/72 sm:p-6">
          More events are added regularly. For official updates, check{" "}
          <a
            href="https://www.redrocksonline.com/events/"
            target="_blank"
            rel="noreferrer noopener"
            className="font-semibold text-[var(--brand-cyan)] underline underline-offset-2"
          >
            redrocksonline.com/events
          </a>{" "}
          and{" "}
          <a
            href="https://www.axs.com/venues/101164/red-rocks-amphitheatre-morrison-tickets"
            target="_blank"
            rel="noreferrer noopener"
            className="font-semibold text-[var(--brand-cyan)] underline underline-offset-2"
          >
            AXS Red Rocks listings
          </a>
          .
        </div>
      </section>
    </main>
  );
}
