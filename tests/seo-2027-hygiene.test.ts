import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildGuideArticleJsonLd } from "../lib/seo/articleJsonLd";
import { GET as getSitemapXml } from "../app/sitemap.xml/route";
import { ACTIVE_PARR_VENUE_SLUGS } from "../lib/servedVenues";

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("1. Homepage, About, and Social pages use absolute title so layout template never duplicates brand suffix", () => {
  const homeSource = readRepoFile("app/page.tsx");
  assert.match(homeSource, /title:\s*\{\s*absolute:\s*"Red Rocks Shuttle & Private Group Transportation \| Party at Red Rocks"\s*\}/);

  const aboutSource = readRepoFile("app/about/page.tsx");
  assert.match(aboutSource, /title:\s*\{\s*absolute:\s*"About Party at Red Rocks \| Private Colorado Concert Transportation"\s*\}/);

  const socialSource = readRepoFile("app/social/page.tsx");
  assert.match(socialSource, /title:\s*\{\s*absolute:\s*pageVisuals\.social\.title\s*\}/);
});

test("2. Core venue, guide, show, and booking pages do not append '| Party at Red Rocks' to top-level metadata.title", () => {
  const checkedFiles = [
    "app/venues/red-rocks-amphitheatre/page.tsx",
    "app/venues/mishawaka-amphitheatre/page.tsx",
    "app/venues/[slug]/page.tsx",
    "app/shows/[id]/page.tsx",
    "app/guide/local/denver-pickups/page.tsx",
    "app/guide/red-rocks-faq/page.tsx",
    "app/guide/events/tailgate-guide/page.tsx",
    "app/guide/safety/standards/page.tsx",
    "app/guide/safety-and-legitimacy/page.tsx",
    "app/guide/updates/page.tsx",
    "app/guide/local-music-intelligence/page.tsx",
    "app/booking/page.tsx",
    "app/book/page.tsx",
    "app/book/[venue]/page.tsx",
    "app/bands/page.tsx",
    "app/bands/[id]/page.tsx",
    "app/other-venues/page.tsx",
    "app/gallery/page.tsx",
    "app/not-found.tsx",
  ];

  const doubleBrandTitleLine = /^\s*title:\s*["'`][^"'`\n]*\|\s*Party [aA]t Red Rocks["'`]/m;

  for (const relPath of checkedFiles) {
    const src = readRepoFile(relPath);
    // Strip openGraph and twitter blocks before inspecting top-level title declarations
    const withoutSocialBlocks = src
      .replace(/openGraph:\s*\{[\s\S]*?\n\s*\},?/g, "")
      .replace(/twitter:\s*\{[\s\S]*?\n\s*\},?/g, "");
    assert.equal(
      doubleBrandTitleLine.test(withoutSocialBlocks),
      false,
      `${relPath} must not include '| Party at Red Rocks' in top-level metadata.title (layout.tsx already appends it)`,
    );
  }
});

test("3. June, July, and August Red Rocks monthly concert pages serve 2027 catalog and private booking CTAs", () => {
  for (const month of ["june", "july", "august"]) {
    const relPath = `app/red-rocks/concerts/${month}/page.tsx`;
    const src = readRepoFile(relPath);
    assert.ok(src.includes('getEventsCatalog(2027, "redrocks")'), `${relPath} must query 2027 redrocks catalog`);
    assert.equal(src.includes("getEventsCatalog(2026"), false, `${relPath} must not query stale 2026 catalog`);
    assert.ok(src.includes("2027"), `${relPath} must surface 2027 year in metadata/copy`);
    assert.ok(src.includes('target: "private"'), `${relPath} must route CTAs to private booking`);
    assert.equal(src.includes("qty: 2"), false, `${relPath} must not pass legacy per-seat qty: 2`);
    assert.ok(src.includes("BreadcrumbList"), `${relPath} must emit BreadcrumbList structured data`);
  }
});

test("4. Weather, post-show pickup, bag policy, and tailgate FAQ pages are updated to 2027", () => {
  const weather = readRepoFile("app/red-rocks/weather/page.tsx");
  assert.ok(weather.includes("2027"), "weather page must reference 2027");
  assert.equal(weather.includes("2026"), false, "weather page must not contain stale 2026 copy");

  const pickup = readRepoFile("app/guide/show-night-strategy/post-show-pickup-plan/page.tsx");
  assert.ok(pickup.includes("2027"), "post-show pickup plan must reference 2027");
  assert.equal(pickup.includes("(2026)"), false, "post-show pickup plan must not contain stale (2026)");
  assert.ok(pickup.includes("/book/red-rocks-amphitheatre/private"), "post-show pickup plan must link directly to private booking");
  assert.equal(pickup.includes('href="/week/red-rocks"'), false, "post-show pickup plan must not link to legacy /week/red-rocks");

  const bag = readRepoFile("app/guide/logistics/bag-policy/page.tsx");
  assert.ok(bag.includes("2027"), "bag policy must reference 2027");
  assert.equal(bag.includes("2026"), false, "bag policy must not contain stale 2026 heading");

  const tailgateFaq = readRepoFile("app/guide/events/tailgate-guide/page.tsx");
  assert.ok(tailgateFaq.includes("in 2027?"), "tailgate FAQ must ask about 2027");
  assert.equal(tailgateFaq.includes("in 2026?"), false, "tailgate FAQ must not contain stale 2026 question");
});

test("5. buildGuideArticleJsonLd emits valid Article schema and core guide pages wire it", () => {
  const schema = buildGuideArticleJsonLd({
    title: "Red Rocks Weather Guide (2027)",
    description: "Elevation, rain, and layering checklist for Red Rocks Amphitheatre.",
    path: "/red-rocks/weather",
  });

  assert.equal(schema["@type"], "Article");
  assert.equal(schema.url, "https://www.partyatredrocks.com/red-rocks/weather");
  assert.equal(schema.publisher["@type"], "Organization");
  assert.equal(schema.publisher["@id"], "https://www.partyatredrocks.com/#organization");
  assert.equal(schema.publisher.logo.url, "https://www.partyatredrocks.com/brand/red-rocks-shuttle.png");
  const serialized = JSON.stringify(schema);
  assert.equal(serialized.includes("InStock"), false);
  assert.equal(serialized.includes("ItemAvailability"), false);

  const guidePagesWithArticleSchema = [
    "app/red-rocks/weather/page.tsx",
    "app/guide/show-night-strategy/post-show-pickup-plan/page.tsx",
    "app/guide/logistics/bag-policy/page.tsx",
    "app/guide/local/denver-pickups/page.tsx",
    "app/guide/red-rocks-faq/page.tsx",
    "app/guide/tailgating/page.tsx",
    "app/guide/parking/page.tsx",
    "app/guide/parking/best-lots/page.tsx",
    "app/guide/show-night-strategy/page.tsx",
    "app/guide/compare/page.tsx",
    "app/guide/transportation/page.tsx",
    "app/guide/denver-concert-transportation/page.tsx",
  ];

  for (const relPath of guidePagesWithArticleSchema) {
    const src = readRepoFile(relPath);
    assert.ok(src.includes("buildGuideArticleJsonLd"), `${relPath} must emit Article JSON-LD`);
  }
});

test("6. sitemap.xml excludes duplicate and off-topic filler entities while keeping active venues, monthly hubs, and 2027 shows", async () => {
  const response = await getSitemapXml();
  assert.equal(response.status, 200);
  const xml = await response.text();

  const excludedSlugs = [
    "concert-weather",
    "bag-policy",
    "post-concert-transportation",
    "denver-to-red-rocks-transportation",
    "best-campgrounds-near-red-rocks",
    "why-red-rocks-are-red",
    "fountain-formation",
    "dinosaur-history",
    "birds",
    "plants",
    "hawks",
    "mule-deer",
    "rattlesnakes",
    "sandstone",
    "iron-oxide",
  ];

  for (const slug of excludedSlugs) {
    assert.equal(
      xml.includes(`<loc>https://www.partyatredrocks.com/red-rocks/${slug}</loc>`),
      false,
      `sitemap.xml must exclude duplicate/off-topic entity /red-rocks/${slug}`,
    );
  }

  for (const requiredPath of [
    "/red-rocks/concerts/june",
    "/red-rocks/concerts/july",
    "/red-rocks/concerts/august",
    "/red-rocks/weather",
    "/guide/logistics/bag-policy",
    "/book/red-rocks-amphitheatre/private",
  ]) {
    assert.ok(
      xml.includes(`<loc>https://www.partyatredrocks.com${requiredPath}</loc>`),
      `sitemap.xml must include ${requiredPath}`,
    );
  }

  for (const venueSlug of ACTIVE_PARR_VENUE_SLUGS) {
    assert.ok(
      xml.includes(`<loc>https://www.partyatredrocks.com/venues/${venueSlug}</loc>`),
      `sitemap.xml must include active venue /venues/${venueSlug}`,
    );
  }

  assert.ok(xml.includes("<lastmod>2026-12-13</lastmod>"), "sitemap.xml must use fresh lastmod 2026-12-13");
});
