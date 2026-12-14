import Link from "next/link";
import Image from "next/image";
import {
  getDenverDateKey,
  getMultiYearArtistsCatalog,
  getMultiYearEventsCatalog,
  readMultiYearByDateIndex,
  readMultiYearByMonthIndex,
} from "@/lib/events/getCatalog";
import { getMultiYearMediaIndex } from "@/lib/media/getMediaIndex";
import { VENUE_LEDGER_BY_SLUG } from "@/lib/venues/ledgerRegistry";
import { curatedImages } from "@/lib/curatedImages";
import { buildBookingHref } from "@/lib/parrHandoff";

export const revalidate = 3600;

type SP = {
  month?: string;
  day?: string;
  venue?: string;
  artist?: string;
};

type Props = { searchParams: Promise<SP> };

function dateLabel(dateKey: string) {
  const dt = new Date(`${dateKey}T19:00:00`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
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


export const metadata = {
  title: "Colorado Concert Calendar | Red Rocks & Front Range Venues",
  description: "Monthly concert calendar across Red Rocks Amphitheatre, Denver, and Boulder venues with private group ride booking.",
  alternates: { canonical: "https://www.partyatredrocks.com/calendar" },
  robots: { index: false, follow: true },
};

export default async function CalendarPage({ searchParams }: Props) {
  const sp = await searchParams;
  const monthFilter = sp.month || "";
  const dayFilter = sp.day || "";
  const venueFilter = sp.venue || "";
  const artistFilter = sp.artist || "";

  const denverToday = getDenverDateKey();
  const currentYear = Number(denverToday.slice(0, 4));
  const calendarYears = Array.from(new Set([2026, currentYear, currentYear + 1])).sort((a, b) => a - b);

  const [events, artists, byDate, byMonth, mediaIndex] = await Promise.all([
    getMultiYearEventsCatalog({ scope: "all", years: calendarYears }),
    getMultiYearArtistsCatalog({ scope: "all", years: calendarYears }),
    readMultiYearByDateIndex(calendarYears, "all"),
    readMultiYearByMonthIndex(calendarYears, "all"),
    getMultiYearMediaIndex(calendarYears),
  ]);

  const eventById = new Map(events.map((ev) => [ev.id, ev]));
  const artistById = new Map(artists.map((a) => [a.id, a]));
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
  const months = Object.keys(byMonth).sort();
  const currentMonthKey = denverToday.slice(0, 7);
  const firstUpcomingMonth = months.find((m) => m >= currentMonthKey) || months[0] || "";
  const activeMonth = monthFilter && byMonth[monthFilter] ? monthFilter : firstUpcomingMonth;

  const eventsForMonth = (byMonth[activeMonth] || [])
    .map((id) => eventById.get(id))
    .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev))
    .filter((ev) => (venueFilter ? ev.venueId === venueFilter : true))
    .filter((ev) => (artistFilter ? ev.artists.includes(artistFilter) : true));

  const dayKeys = Array.from(new Set(eventsForMonth.map((ev) => ev.dateKey))).sort();
  const firstUpcomingDay = dayKeys.find((d) => d >= denverToday) || dayKeys[0] || "";
  const activeDay = dayFilter && byDate[dayFilter] ? dayFilter : firstUpcomingDay;
  const eventsForDay = eventsForMonth.filter((ev) => (activeDay ? ev.dateKey === activeDay : true));

  function imageForEvent(event: NonNullable<(typeof eventsForDay)[number]>) {
    const eventMedia = mediaIndex?.eventsById?.[event.id] ?? null;
    const primaryArtistId = eventMedia?.artistIds?.[0] ?? event.artists[0] ?? null;
    const artistMediaById = primaryArtistId ? mediaIndex?.artistsById?.[primaryArtistId] ?? null : null;
    const primaryArtistName = event.artistNames[0] || event.name;
    const artistMediaByName = artistMediaMap[normalizeComparable(primaryArtistName)];
    const eventImage = eventMedia?.image?.primary && eventMedia.image.primary !== curatedImages.showFallback
      ? eventMedia.image.primary
      : null;

    return (
      eventImage ||
      artistMediaById?.image.primary ||
      artistMediaById?.sources.spotifyImage ||
      artistMediaById?.sources.ticketmasterImage ||
      artistMediaByName?.primary ||
      artistMediaByName?.spotifyImage ||
      artistMediaByName?.ticketmasterImage ||
      event.image ||
      curatedImages.showFallback
    );
  }

  return (
    <main className="comic-page pt-24 pb-10">
      <section className="comic-wrap">
        <div className="comic-hero">
          <div className="comic-kicker">Calendar</div>
          <h1 className="comic-title">2026–2027 Concert Calendar</h1>
          <p className="comic-copy">Built from verified concert catalog indexes with venue and artist filters. Looking for Red Rocks private rides?</p>
          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="comic-btn comic-btn-primary" href="/red-rocks/concerts">
              2027 Red Rocks Concert Schedule →
            </Link>
            <Link className="comic-btn comic-btn-secondary" href="/book/red-rocks-amphitheatre/private/suv">
              Unified Private Checkout
            </Link>
          </div>
        </div>

        <section className="comic-panel" style={{ marginTop: 14 }}>
          <div className="comic-tag">Filters</div>
          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {months.map((month) => (
              <Link
                key={month}
                className="comic-btn comic-btn-secondary"
                href={`/calendar?month=${encodeURIComponent(month)}${venueFilter ? `&venue=${encodeURIComponent(venueFilter)}` : ""}${artistFilter ? `&artist=${encodeURIComponent(artistFilter)}` : ""}`}
              >
                {month}
              </Link>
            ))}
          </div>
          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {Array.from(VENUE_LEDGER_BY_SLUG.keys()).sort().map((venueId) => (
              <Link
                key={venueId}
                className="comic-btn comic-btn-secondary"
                href={`/calendar?month=${encodeURIComponent(activeMonth)}&venue=${encodeURIComponent(venueId)}${artistFilter ? `&artist=${encodeURIComponent(artistFilter)}` : ""}`}
              >
                {VENUE_LEDGER_BY_SLUG.get(venueId)?.name || venueId}
              </Link>
            ))}
          </div>
          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {artists.slice(0, 40).map((artist) => (
              <Link
                key={artist.id}
                className="comic-btn comic-btn-secondary"
                href={`/calendar?month=${encodeURIComponent(activeMonth)}${venueFilter ? `&venue=${encodeURIComponent(venueFilter)}` : ""}&artist=${encodeURIComponent(artist.id)}`}
              >
                {artist.name}
              </Link>
            ))}
          </div>
        </section>

        <section className="comic-panel" style={{ marginTop: 14 }}>
          <div className="comic-tag">Day Grid</div>
          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {dayKeys.map((day) => (
              <Link
                key={day}
                className="comic-btn comic-btn-secondary"
                href={`/calendar?month=${encodeURIComponent(activeMonth)}&day=${encodeURIComponent(day)}${venueFilter ? `&venue=${encodeURIComponent(venueFilter)}` : ""}${artistFilter ? `&artist=${encodeURIComponent(artistFilter)}` : ""}`}
              >
                {day}
              </Link>
            ))}
          </div>
        </section>

        <section className="comic-panel" style={{ marginTop: 14 }}>
          <div className="comic-tag">Shows {activeDay ? `• ${dateLabel(activeDay)}` : ""}</div>
          <div className="comic-grid" style={{ marginTop: 12 }}>
            {eventsForDay.map((event) => {
              const image = imageForEvent(event);
              return (
              <article key={event.id} className="comic-panel">
                <div style={{ position: "relative", aspectRatio: "16 / 9", overflow: "hidden", borderRadius: 18, marginBottom: 12 }}>
                  <Image
                    src={image}
                    alt={`${event.name} artist image`}
                    fill
                    unoptimized={!image.startsWith("/")}
                    sizes="(min-width: 900px) 33vw, 100vw"
                    style={{ objectFit: "cover" }}
                  />
                </div>
                <div className="comic-h3">{event.name}</div>
                <p className="comic-copy">{event.dateKey}</p>
                <p className="comic-copy">{VENUE_LEDGER_BY_SLUG.get(event.venueId)?.name || event.venueId}</p>
                <p className="comic-copy">{event.artistNames.join(", ")}</p>
                <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Link className="comic-btn comic-btn-secondary" href={`/shows/${encodeURIComponent(event.id)}`}>
                    Show
                  </Link>
                  <Link className="comic-btn comic-btn-secondary" href={`/venues/${encodeURIComponent(event.venueId)}`}>
                    Venue
                  </Link>
                  {event.artists[0] ? (
                    <Link className="comic-btn comic-btn-secondary" href={`/artists/${encodeURIComponent((event.artistNames[0] || event.artists[0]).replace(/^artist-/, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""))}`}>
                      Band
                    </Link>
                  ) : null}
                  {event.dateKey >= denverToday ? (
                    <Link
                      className="comic-btn comic-btn-primary"
                      href={
                        event.venueId === "red-rocks-amphitheatre"
                          ? buildBookingHref({
                              target: "private-option",
                              venue: "red-rocks-amphitheatre",
                              option: "suv",
                              overrides: {
                                show: event.id,
                                date: event.dateKey,
                                artist: event.artistNames[0] || event.name,
                              },
                            })
                          : buildBookingHref({
                              target: "book",
                              venue: event.venueId,
                              overrides: {
                                date: event.dateKey,
                                artist: event.artistNames[0] || event.name,
                              },
                            })
                      }
                    >
                      Book Private Ride
                    </Link>
                  ) : (
                    <Link className="comic-btn comic-btn-secondary" href={`/shows/${encodeURIComponent(event.id)}`}>
                      Completed Show
                    </Link>
                  )}
                </div>
              </article>
              );
            })}
            {eventsForDay.length === 0 ? <p className="comic-copy">No events in this view.</p> : null}
          </div>
        </section>
      </section>
    </main>
  );
}
