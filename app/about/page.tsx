import Link from "next/link";
import { ArrowRight, CarFront, Clock3, Headphones, ShieldCheck } from "lucide-react";
import { curatedImages } from "@/lib/curatedImages";
import { PARR_COMPLETE_TOTAL_DISCLOSURE } from "@/lib/pricing";
import {
  SUBURBAN_ALL_IN_TOTAL_LABEL,
  SUBURBAN_ITEMIZED_LABEL,
  VAN_ALL_IN_TOTAL_LABEL,
  VAN_ITEMIZED_LABEL,
} from "@/lib/rideCatalog";

export const metadata = {
  title: { absolute: "About Party at Red Rocks | Private Colorado Concert Transportation" },
  description:
    "Independent Colorado concert transportation provider with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and GoSno during the winter ski season.",
  alternates: {
    canonical: "/about",
  },
  openGraph: {
    title: "About Party at Red Rocks | Private Colorado Concert Transportation",
    description:
      "Independent Colorado concert transportation provider with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and GoSno during the winter ski season.",
    url: "https://www.partyatredrocks.com/about",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "About Party at Red Rocks | Private Colorado Concert Transportation",
    description:
      "Independent Colorado concert transportation provider with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and GoSno during the winter ski season.",
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "AboutPage",
      "@id": "https://www.partyatredrocks.com/about#webpage",
      url: "https://www.partyatredrocks.com/about",
      name: "About Party at Red Rocks | Private Colorado Concert Transportation",
      description:
        "Independent Colorado concert transportation provider with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and GoSno during the winter ski season.",
      mainEntity: { "@id": "https://www.partyatredrocks.com/#organization" },
    },
    {
      "@type": "Organization",
      "@id": "https://www.partyatredrocks.com/#organization",
      name: "Party at Red Rocks",
      url: "https://www.partyatredrocks.com/",
      logo: "https://www.partyatredrocks.com/brand/red-rocks-shuttle.png",
      image: "https://www.partyatredrocks.com/fleet/fleet-suburban.jpg",
      description:
        "Independent Colorado concert transportation provider with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and GoSno during the winter ski season.",
      telephone: "+1-720-369-6292",
      email: "hello@partyatredrocks.com",
      areaServed: [
        { "@type": "City", name: "Denver, CO" },
        { "@type": "City", name: "Golden, CO" },
        { "@type": "City", name: "Morrison, CO" },
      ],
      sameAs: [
        "https://www.instagram.com/partyatredrocks",
        "https://www.facebook.com/redrockstransportation/",
        "https://x.com/partyatredrocks",
      ],
    },
    {
      "@type": "Service",
      "@id": "https://www.partyatredrocks.com/#service",
      name: "Private Red Rocks Concert Transportation",
      serviceType: "Private concert transportation",
      description:
        "Private concert transportation to and from Red Rocks Amphitheatre in private Suburbans and passenger vans.",
      provider: { "@id": "https://www.partyatredrocks.com/#organization" },
      areaServed: [
        { "@type": "City", name: "Denver, CO" },
        { "@type": "City", name: "Golden, CO" },
        { "@type": "City", name: "Morrison, CO" },
      ],
    },
  ],
};

const servicePoints = [
  {
    title: "Private service only",
    copy: "Your group gets its own vehicle rather than sharing a ride with unrelated passengers.",
    icon: ShieldCheck,
  },
  {
    title: "Private rides for groups",
    copy: "Choose a Private Suburban or private van based on your group size and show-night plan.",
    icon: CarFront,
  },
  {
    title: "Show-night timing",
    copy: "Pickup details are confirmed before the show, with the return plan already built into your ride.",
    icon: Clock3,
  },
  {
    title: "Text support",
    copy: "If you need help with your ride, support is available by text or phone.",
    icon: Headphones,
  },
];

export default function AboutPage() {
  return (
    <main className="brand-page bg-[radial-gradient(circle_at_top,rgba(255,91,46,0.15),transparent_26%),radial-gradient(circle_at_18%_10%,rgba(59,130,246,0.14),transparent_18%),linear-gradient(180deg,#0b0b0f_0%,#0b0b0f_100%)] px-4 pb-14 pt-24 text-white sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />
      <section className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <section
          className="brand-panel relative min-h-[420px] overflow-hidden rounded-[32px] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.45)] sm:min-h-[460px] sm:p-10 lg:min-h-[520px] lg:p-12"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.5), rgba(0,0,0,0.72)), linear-gradient(110deg, rgba(11,11,15,0.84) 0%, rgba(11,11,15,0.58) 40%, rgba(11,11,15,0.9) 100%), url(${curatedImages.aboutHero})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
          }}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,91,46,0.18),transparent_28%),radial-gradient(circle_at_top_right,rgba(59,130,246,0.14),transparent_28%)]" />
          <div className="relative max-w-3xl">
            <div className="inline-flex items-center rounded-full border border-white/12 bg-white/6 px-4 py-2 text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-cyan)]">
              About Party at Red Rocks
            </div>
            <h1 className="mt-5 text-[2.5rem] font-black uppercase leading-[0.94] tracking-[-0.04em] sm:text-[4rem] lg:text-[5rem]">
              Private Red Rocks rides for show night
            </h1>
            <p className="mt-5 max-w-2xl text-[16px] font-semibold leading-7 text-white/90 sm:text-xl">
              Independent Colorado concert transportation with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs Party at Red Rocks during the summer concert season and{" "}
              <a
                href="https://gosno.co"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-white/40 underline-offset-4 hover:text-[var(--brand-cyan)]"
              >
                GoSno
              </a>{" "}
              during the winter ski season.
            </p>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/68 sm:text-[15px]">
              For Red Rocks concerts, your group keeps one vehicle and one ride plan from pickup through the post-show return. No shared seats or per-person fares.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/book/red-rocks-amphitheatre/private"
                className="brand-button-primary inline-flex min-h-12 items-center justify-center px-6 text-sm font-black uppercase tracking-[0.16em]"
              >
                View Private Vehicles
              </Link>
              <Link
                href="/red-rocks/shuttle"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/14 bg-white/6 px-6 text-sm font-black uppercase tracking-[0.16em] text-white transition hover:bg-white/10"
              >
                Transportation Details
              </Link>
            </div>
          </div>
        </section>

        <section className="brand-panel rounded-[30px] border border-white/12 bg-[radial-gradient(ellipse_at_top,rgba(255,91,46,0.12),transparent_50%),linear-gradient(180deg,rgba(20,20,26,0.96)_0%,rgba(11,11,15,0.98)_100%)] p-6 sm:p-8 lg:p-10 shadow-[0_24px_80px_rgba(0,0,0,0.36)]">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-orange)]">
            Company Overview &amp; Seasonal Network
          </div>
          <h2 className="mt-2 text-2xl font-black uppercase tracking-[-0.03em] sm:text-3xl">
            Independent Colorado Seasonal Transportation Network
          </h2>
          <p className="mt-4 max-w-3xl text-base leading-7 text-white/84 sm:text-lg">
            Party at Red Rocks provides prearranged private Suburban and passenger-van concert transportation in Colorado with 24/7 scheduled service subject to live vehicle and schedule availability. The same Colorado transportation operation runs{" "}
            <strong className="text-white">Party at Red Rocks</strong> during the summer concert season and{" "}
            <a
              href="https://gosno.co"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--brand-cyan)] underline decoration-[var(--brand-cyan)]/40 underline-offset-4 hover:text-white"
            >
              GoSno
            </a>{" "}
            during the winter ski season for private airport-to-resort mountain transfers.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-4 pt-6 border-t border-white/10 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/8 bg-white/4 p-4 text-center">
              <div className="text-2xl font-black text-white sm:text-3xl">Private Fleet</div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-white/60">Suburbans &amp; Passenger Vans</div>
            </div>
            <div className="rounded-2xl border border-white/8 bg-white/4 p-4 text-center">
              <div className="text-2xl font-black text-[var(--brand-cyan)] sm:text-3xl">24/7 Service</div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-white/60">Subject to Live Availability</div>
            </div>
            <div className="rounded-2xl border border-white/8 bg-white/4 p-4 text-center">
              <div className="text-2xl font-black text-[var(--brand-orange)] sm:text-3xl">Summer &amp; Winter</div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-white/60">Party at Red Rocks &amp; GoSno</div>
            </div>
          </div>
        </section>

        <section className="brand-panel rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-cyan)]">
            Show-Night Transportation
          </div>
          <h2 className="mt-2 text-2xl font-black uppercase tracking-[-0.03em] sm:text-3xl">
            One private ride plan for your group
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {servicePoints.map((point) => {
              const Icon = point.icon;
              return (
                <article key={point.title} className="brand-card rounded-[26px] p-6">
                  <Icon className="h-5 w-5 text-[var(--brand-orange)]" />
                  <h3 className="mt-4 text-xl font-black uppercase tracking-[-0.03em] text-white">{point.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-white/70">{point.copy}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="brand-card rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-orange)]">
            How riders use it
          </div>
          <div className="mt-4 max-w-4xl space-y-4 text-sm leading-7 text-white/72">
            <p>Choose the private vehicle that fits your group and complete the booking online.</p>
            <p>Pickup details are confirmed before show night so everyone knows the plan before the concert.</p>
            <p>After the show, your return ride is part of the same private transportation plan.</p>
          </div>
        </section>

        <section className="brand-panel rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-cyan)]">
            Fleet &amp; Current Service
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <article className="brand-card rounded-[26px] p-6">
              <h3 className="text-2xl font-black uppercase tracking-[-0.03em] text-white">Private Concert Fleet</h3>
              <p className="mt-3 text-sm leading-6 text-white/70">
                Party at Red Rocks offers private transportation only: the Private Suburban ({SUBURBAN_ALL_IN_TOTAL_LABEL} total: {SUBURBAN_ITEMIZED_LABEL} for up to 6 passengers) and the Private Van ({VAN_ALL_IN_TOTAL_LABEL} total: {VAN_ITEMIZED_LABEL} for up to 10 passengers). {PARR_COMPLETE_TOTAL_DISCLOSURE} All rides are prearranged and subject to live vehicle and schedule availability.
              </p>
              <Link href="/book/red-rocks-amphitheatre/private" className="brand-link mt-5 inline-flex items-center text-sm font-bold">
                View Private Vehicles
                <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </article>
            <article className="brand-card rounded-[26px] p-6">
              <h3 className="text-2xl font-black uppercase tracking-[-0.03em] text-white">Winter Ski Season: GoSno</h3>
              <p className="mt-3 text-sm leading-6 text-white/70">
                Outside the Red Rocks concert calendar, the same Colorado transportation operation runs GoSno during the winter ski season, providing private SUV and passenger-van airport transfers between Denver (DEN), Colorado Springs (COS), and Colorado mountain resorts.
              </p>
              <a
                href="https://gosno.co"
                target="_blank"
                rel="noopener noreferrer"
                className="brand-link mt-5 inline-flex items-center text-sm font-bold"
              >
                Visit GoSno Winter Ski Transfers
                <ArrowRight className="ml-1 h-4 w-4" />
              </a>
            </article>
          </div>
        </section>

        <section className="brand-panel rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--brand-cyan)]">
            The goal
          </div>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-white/72">
            Make getting to and from Red Rocks easier by giving your group one clear private transportation plan for the night.
          </p>
        </section>
      </section>
    </main>
  );
}
