import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { GuideVisualHero } from "@/components/guide/GuideVisualHero";
import { guideVisuals } from "@/lib/guideVisuals";
import { curatedImages } from "@/lib/curatedImages";
import { pageVisuals } from "@/lib/pageVisuals";
import { buildGuideArticleJsonLd } from "@/lib/seo/articleJsonLd";

const COMPARE_VISUALS = [
  {
    title: "Private Suburban ($518.96 total)",
    body: "$499.00 base + $19.96 Booking fee (4%). Up to 6 guests in one full-size Suburban—door-to-door pickup, Upper North Lot tailgate gear, driver waiting on-site, and direct ride home.",
    imageSrc: "/images/redesign/private-suburban-black.webp",
    imageAlt: "Representative Chevrolet Suburban for private Red Rocks groups up to 6 guests",
    disclosure: "Representative vehicle; exact vehicle may vary.",
  },
  {
    title: "Private Van ($726.96 total)",
    body: "$699.00 base + $27.96 Booking fee (4%). Up to 10 guests in one 10-passenger van—everyone arrives, tailgates in Upper North Lot, and rides home together.",
    imageSrc: "/images/redesign/private-van-black.webp",
    imageAlt: "Representative 10-passenger van for Red Rocks concert groups",
    disclosure: "Representative vehicle; exact vehicle may vary.",
  },
  {
    title: "Rideshare & Third-Party Buses",
    body: "Fixed bar bus stops or Jurassic Lot post-encore rideshare queues mean walking, splitting cars, and nowhere to lock tailgate gear.",
    imageSrc: curatedImages.compareHero,
    imageAlt: "Red Rocks concert arrival and parking comparison at dusk",
    disclosure: null,
  },
] as const;

const SITE = "https://www.partyatredrocks.com";

export const metadata: Metadata = {
  title: pageVisuals.compare.title,
  description: pageVisuals.compare.description,
  alternates: { canonical: `${SITE}/guide/compare` },
  openGraph: {
    title: pageVisuals.compare.title,
    description: pageVisuals.compare.description,
    url: `${SITE}/guide/compare`,
    type: "article",
    images: [{ url: pageVisuals.compare.shareImage, alt: "Comparing Red Rocks ride options" }],
  },
  twitter: {
    card: "summary_large_image",
    title: pageVisuals.compare.title,
    description: pageVisuals.compare.description,
    images: [pageVisuals.compare.shareImage],
  },
};

export default function ShuttleComparison() {
  const comparisonSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: "Red Rocks Private Transportation",
    provider: {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "Party at Red Rocks",
      url: SITE,
    },
    description: "Private SUV ($518.96 total: $499.00 base + $19.96 Booking fee (4%)) and 10-passenger van ($726.96 total: $699.00 base + $27.96 Booking fee (4%)) service vs broker shuttles and rideshare for Red Rocks concerts.",
    offers: {
      "@type": "AggregateOffer",
      lowPrice: "518.96",
      highPrice: "726.96",
      priceCurrency: "USD",
    },
  };

  const articleJsonLd = buildGuideArticleJsonLd({
    title: pageVisuals.compare.title,
    description: pageVisuals.compare.description,
    path: "/guide/compare",
    image: curatedImages.compareHero,
  });

  return (
    <main className="min-h-screen bg-surface px-6 py-20 text-white">
      <div className="mx-auto max-w-5xl">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(comparisonSchema) }} />

        <GuideVisualHero
          eyebrow={guideVisuals.transportation.eyebrow}
          title="Comparing Red Rocks Ride Options"
          copy="Use the actual tradeoffs, not generic transport filler: Private Suburban ($518.96 total) or Private Van ($726.96 total) vs rideshare surges and broker shuttles. Your complete total is shown before payment."
          imageSrc={curatedImages.compareHero}
          imageAlt="Red Rocks arrival and transport planning context at sunset"
          actions={
            <>
              <Link href="/book/red-rocks-amphitheatre/private/suv" className="btn-primary">
                Book Private Suburban ($518.96 Total)
              </Link>
              <Link href="/book/red-rocks-amphitheatre/private/van" className="btn-ghost">
                Book Private Van ($726.96 Total)
              </Link>
            </>
          }
        />

        <section className="mt-10 grid gap-4 md:grid-cols-3">
          {COMPARE_VISUALS.map((item) => (
            <article key={item.title} className="overflow-hidden rounded-3xl border border-soft bg-surface-strong">
              <div className="relative aspect-[16/10] border-b border-soft">
                <Image src={item.imageSrc} alt={item.imageAlt} fill className="object-cover" sizes="(min-width: 1024px) 30vw, 100vw" />
              </div>
              <div className="p-5">
                <p className="text-[11px] font-black uppercase tracking-[0.22em] text-cyan-300">Compare</p>
                <h2 className="mt-3 text-2xl font-black tracking-tight">{item.title}</h2>
                <p className="mt-3 text-soft leading-relaxed">{item.body}</p>
                {item.disclosure ? (
                  <p className="mt-2 text-xs text-white/55">{item.disclosure}</p>
                ) : null}
              </div>
            </article>
          ))}
        </section>

        <div className="mt-10 overflow-x-auto rounded-3xl border border-soft shadow-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-surface text-white">
                <th className="p-5">Feature</th>
                <th className="p-5">Party at Red Rocks</th>
                <th className="p-5">Broker/Public Vans</th>
                <th className="p-5">Rideshare (Uber/Lyft)</th>
              </tr>
            </thead>
            <tbody className="text-strong">
              <tr className="border-b border-soft">
                <td className="p-5 font-bold">Round-Trip Total</td>
                <td className="p-5 font-bold text-green-400">$518.96 SUV / $726.96 Van (incl. 4% Booking fee)</td>
                <td className="p-5">$65 - $85/person</td>
                <td className="p-5 text-[#ffb07c]">Surge: $120 - $250 each way</td>
              </tr>
              <tr className="border-b border-soft bg-white/5">
                <td className="p-5 font-bold">Staging & Tailgate</td>
                <td className="p-5 font-bold text-[#ffb07c]">Upper North Lot + Chairs, Cooler, Speaker & Ice</td>
                <td className="p-5">Drop-off only (no gear storage)</td>
                <td className="p-5">Jurassic Lot (long uphill hike)</td>
              </tr>
              <tr className="border-b border-soft">
                <td className="p-5 font-bold">Door-to-Door Pickup?</td>
                <td className="p-5 font-bold text-green-400">Yes (Custom Address)</td>
                <td className="p-5">No (Fixed Hubs Only)</td>
                <td className="p-5">Yes (Subject to surges)</td>
              </tr>
              <tr>
                <td className="p-5 font-bold">Legal Authority</td>
                <td className="p-5 font-bold underline">PUC LL-02649</td>
                <td className="p-5">Mixed / Third-Party</td>
                <td className="p-5">Individual Contractors</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-10 grid gap-10 md:grid-cols-2">
          <section className="rounded-3xl border border-soft bg-surface-strong p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl">
            <h3 className="mb-4 text-2xl font-bold text-white">Why we bypass the broker trap</h3>
            <p className="text-soft leading-relaxed">
              Many popular shuttle sites are actually <strong>brokers</strong> who farm out your ride to third-party drivers.
              This often leads to ghost shuttles or late arrivals. At Party at Red Rocks, we run the actual plan with one operator and one point of contact.
            </p>
          </section>

          <section className="rounded-3xl border border-soft bg-surface-strong p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl">
            <h3 className="mb-4 text-2xl font-bold text-white">The Top Circle difference</h3>
            <p className="text-soft leading-relaxed">
              Most competitors drop you in the Upper North Lot. Our <Link href="/book/red-rocks-amphitheatre/private" className="text-[#4cc9f0] underline">private SUV service</Link> uses
              Top Circle access, putting your group closer to the venue and keeping the arrival cleaner.
            </p>
          </section>
        </div>

        <div className="mt-16 rounded-3xl border border-[#3df3ff]/30 bg-[linear-gradient(180deg,rgba(61,243,255,0.18),rgba(29,191,211,0.16))] p-12 text-center text-white shadow-2xl transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl">
          <h2 className="mb-4 text-3xl font-black text-white">Ready for a smoother ride?</h2>
          <p className="mb-8 text-xl">Stop comparing and book the transport plan that actually fits the night.</p>
          <div className="flex flex-col justify-center gap-4 md:flex-row">
            <Link href="/book/red-rocks-amphitheatre/private/suv" className="rounded-full bg-[#3df3ff] px-8 py-4 font-black text-[#08111e] transition hover:bg-[#62f6ff]">
              Book Private Suburban ($518.96 Total)
            </Link>
            <Link href="/book/red-rocks-amphitheatre/private/van" className="brand-button-secondary inline-flex items-center justify-center rounded-full px-8 py-4 font-black">
              Book Private Van ($726.96 Total)
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
