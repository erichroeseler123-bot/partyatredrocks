import Link from "next/link";
import { getEventsCatalog } from "@/lib/events/getCatalog";
import type { HandoffSearchParams } from "@/lib/parrHandoff";
import { buildBookingHref } from "@/lib/parrHandoff";
import { PARR_2027_OPTION_B_PRICING_AUTHORITY, PARR_COMPLETE_TOTAL_DISCLOSURE } from "@/lib/pricing";

export const revalidate = 1800;

const SITE = "https://www.partyatredrocks.com";
const SUV = PARR_2027_OPTION_B_PRICING_AUTHORITY.suv;
const VAN = PARR_2027_OPTION_B_PRICING_AUTHORITY.van;

export const metadata = {
  title: "Red Rocks Concerts in July 2027 | Schedule & Private Rides",
  description: `Verified July 2027 Red Rocks Amphitheatre concerts with peak-summer arrival logistics, post-encore exit planning, and ${SUV.allInTotalFormatted} Suburban / ${VAN.allInTotalFormatted} Van private rides.`,
  alternates: { canonical: `${SITE}/red-rocks/concerts/july` },
};

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function monthOf(dateKey: string): number {
  const month = Number.parseInt(dateKey.split("-")[1] ?? "0", 10);
  return Number.isFinite(month) ? month : 0;
}

export default async function RedRocksConcertsJulyPage({
  searchParams,
}: {
  searchParams: Promise<HandoffSearchParams>;
}) {
  const sp = await searchParams;
  const events = (await getEventsCatalog(2027, "redrocks"))
    .filter((event) => monthOf(event.dateKey) === 7)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Red Rocks Concerts", item: `${SITE}/red-rocks/concerts` },
      { "@type": "ListItem", position: 3, name: "July 2027", item: `${SITE}/red-rocks/concerts/july` },
    ],
  };

  return (
    <main className="comic-page pt-24 pb-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <section className="comic-wrap">
        <div className="comic-hero">
          <div className="comic-kicker">2027 Concert Calendar</div>
          <h1 className="comic-title">Red Rocks Concerts: July 2027</h1>
          <p className="comic-copy">
            Verified July 2027 Red Rocks Amphitheatre concerts with show details, peak-summer heat and thunderstorm prep,
            and direct private round-trip vehicle booking before sellout dates fill up.
          </p>
          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/red-rocks/concerts" className="comic-btn comic-btn-secondary">
              All 2027 Shows
            </Link>
            <Link href="/red-rocks/concerts/june" className="comic-btn comic-btn-secondary">
              June 2027
            </Link>
            <Link href="/red-rocks/concerts/august" className="comic-btn comic-btn-secondary">
              August 2027
            </Link>
            <Link
              href={buildBookingHref({
                target: "private",
                venue: "red-rocks-amphitheatre",
                searchParams: sp,
              })}
              className="comic-btn comic-btn-primary"
            >
              Book Private Ride ({SUV.allInTotalFormatted} / {VAN.allInTotalFormatted})
            </Link>
          </div>
        </div>

        <section className="comic-panel" style={{ marginTop: 16 }}>
          <div className="comic-tag">July 2027 Verified Lineup</div>
          {events.length ? (
            <div className="comic-grid" style={{ marginTop: 10 }}>
              {events.map((event) => (
                <article key={event.id} className="comic-panel">
                  <div className="comic-tag">{event.dateKey}</div>
                  <h2 className="comic-h3" style={{ marginTop: 8 }}>
                    {event.name}
                  </h2>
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
                  <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link href={`/shows/${encodeURIComponent(event.id)}`} className="comic-btn comic-btn-secondary">
                      Show Details
                    </Link>
                    <Link
                      href={buildBookingHref({
                        target: "private",
                        venue: "red-rocks-amphitheatre",
                        searchParams: sp,
                        overrides: {
                          show: event.id,
                          event: event.id,
                          date: event.dateKey,
                          artist: event.artistNames[0] ?? event.name,
                        },
                      })}
                      className="comic-btn comic-btn-primary"
                    >
                      Book Private Ride
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="comic-copy" style={{ marginTop: 8 }}>
              New July 2027 Red Rocks dates are published as official announcements go live. Check the{" "}
              <Link href="/red-rocks/concerts" className="underline">
                full 2027 Red Rocks concert calendar
              </Link>{" "}
              or reserve private transportation for your confirmed show date.
            </p>
          )}
        </section>

        <section className="comic-panel" style={{ marginTop: 16 }}>
          <div className="comic-tag">July 2027 Peak-Summer Logistics</div>
          <div className="comic-grid" style={{ marginTop: 10 }}>
            <article className="comic-panel">
              <h2 className="comic-h3">Heat, Hydration &amp; Monsoon Cells</h2>
              <p className="comic-copy" style={{ marginTop: 6 }}>
                July is the warmest month at Red Rocks (80–90°F afternoons at 6,450 ft) with brief monsoon thunderstorms
                that can pause doors or drench open lots. Hydrate early, pack a compact poncho under the 18&quot; x 12&quot;
                bag limit, and leave dry backups secured inside your waiting private vehicle.
              </p>
            </article>
            <article className="comic-panel">
              <h2 className="comic-h3">Peak Sellout Traffic &amp; Exit Strategy</h2>
              <p className="comic-copy" style={{ marginTop: 6 }}>
                Holiday-week and weekend July sellouts fill Upper North and Upper South lots early and push post-show
                rideshare pickups to the Jurassic Lot (Entrance 2). Booking one private SUV or van keeps your entire
                group on one door-to-door schedule with a dedicated driver waiting through the encore.
              </p>
            </article>
            <article className="comic-panel">
              <h2 className="comic-h3">Flat 2027 Whole-Vehicle Pricing</h2>
              <p className="comic-copy" style={{ marginTop: 6 }}>
                Private Suburban (up to 6 guests): {SUV.allInTotalFormatted} total ({SUV.itemizedSummary}). Private Van
                (up to 10 guests): {VAN.allInTotalFormatted} total ({VAN.itemizedSummary}). {PARR_COMPLETE_TOTAL_DISCLOSURE}
              </p>
              <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Link href="/guide/tailgating" className="comic-btn comic-btn-secondary">
                  Tailgating Guide
                </Link>
                <Link href="/red-rocks/what-to-wear" className="comic-btn comic-btn-secondary">
                  What to Wear
                </Link>
                <Link href="/guide/local/denver-pickups" className="comic-btn comic-btn-secondary">
                  Denver Pickups
                </Link>
              </div>
            </article>
          </div>
        </section>
      </section>
    </main>
  );
}
