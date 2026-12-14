import Link from "next/link";
import { getDenverDateKey, getUpcomingEventsCatalog } from "@/lib/events/getCatalog";
import { buildBookingHref } from "@/lib/parrHandoff";

export const revalidate = 3600;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function monthLabel(monthKey: string): string {
  const d = new Date(`${monthKey}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return monthKey;
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export const metadata = {
  title: "Red Rocks Concerts by Month | 2027 Monthly Schedule Overview",
  description:
    "Browse upcoming 2027 Red Rocks Amphitheatre concerts organized month by month and jump straight to show pages or private vehicle checkout.",
  alternates: { canonical: "https://www.partyatredrocks.com/red-rocks/concerts" },
  robots: { index: false, follow: true },
};

export default async function RedRocksMonthlyPage() {
  const denverToday = getDenverDateKey();
  const currentYear = Number(denverToday.slice(0, 4));
  const years = Array.from(new Set([currentYear, currentYear + 1, 2027])).sort((a, b) => a - b);

  const upcomingEvents = await getUpcomingEventsCatalog({
    scopes: ["redrocks"],
    fromDateKey: denverToday,
    years,
    venueId: "red-rocks-amphitheatre",
    limit: 200,
  });

  const byMonth = upcomingEvents.reduce<Record<string, typeof upcomingEvents>>((acc, ev) => {
    const key = ev.dateKey.slice(0, 7);
    if (!acc[key]) acc[key] = [];
    acc[key].push(ev);
    return acc;
  }, {});
  const monthKeys = Object.keys(byMonth).sort();

  return (
    <main className="comic-page pt-24 pb-10">
      <section className="comic-wrap">
        <div className="comic-hero">
          <div className="comic-kicker">2027 Red Rocks Monthly Overview</div>
          <h1 className="comic-title">Red Rocks Concerts by Month</h1>
          <p className="comic-copy">
            Live upcoming 2027 Red Rocks schedule grouped by month. For artist search, date filtering, and live vehicle
            availability, open the canonical 2027 Red Rocks Concert Schedule.
          </p>
          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="comic-btn comic-btn-primary" href="/red-rocks/concerts">
              2027 Red Rocks Concert Schedule →
            </Link>
            <Link className="comic-btn comic-btn-secondary" href="/book/red-rocks-amphitheatre/private/suv">
              Unified Private Checkout
            </Link>
            <Link className="comic-btn comic-btn-secondary" href="/red-rocks">
              Red Rocks Hub
            </Link>
          </div>
        </div>

        {monthKeys.length === 0 ? (
          <section className="comic-panel" style={{ marginTop: 16 }}>
            <p className="comic-copy">No upcoming Red Rocks shows found yet.</p>
          </section>
        ) : (
          <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
            {monthKeys.map((monthKey) => {
              const monthEvents = (byMonth[monthKey] ?? []).sort((a, b) =>
                a.dateKey.localeCompare(b.dateKey)
              );

              return (
                <section key={monthKey} className="comic-panel">
                  <div className="comic-tag">{monthLabel(monthKey)}</div>
                  <p className="comic-copy" style={{ marginTop: 8 }}>
                    {monthEvents.length} verified show{monthEvents.length === 1 ? "" : "s"}
                  </p>
                  <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                    {monthEvents.map((event) => {
                      const bookHref = buildBookingHref({
                        target: "private-option",
                        venue: "red-rocks-amphitheatre",
                        option: "suv",
                        overrides: {
                          show: event.id,
                          date: event.dateKey,
                          artist: event.artistNames[0] || event.name,
                        },
                      });
                      return (
                        <article key={event.id} className="comic-panel">
                          <div className="comic-h3">{event.name}</div>
                          <p className="comic-copy" style={{ marginTop: 6 }}>
                            {event.dateKey}
                          </p>
                          {event.artistNames.length ? (
                            <p className="comic-copy" style={{ marginTop: 6 }}>
                              {event.artistNames.map((name, idx) => (
                                <span key={`${event.id}-${name}`}>
                                  <Link href={`/artists/${encodeURIComponent(slugify(name))}`} className="underline">
                                    {name}
                                  </Link>
                                  {idx < event.artistNames.length - 1 ? ", " : ""}
                                </span>
                              ))}
                            </p>
                          ) : null}
                          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <Link className="comic-btn comic-btn-primary" href={bookHref}>
                              Book Private Ride
                            </Link>
                            <Link className="comic-btn comic-btn-secondary" href={`/shows/${encodeURIComponent(event.id)}`}>
                              Show Page
                            </Link>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
