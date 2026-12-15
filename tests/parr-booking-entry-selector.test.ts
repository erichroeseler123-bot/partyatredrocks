import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildCanonicalRedRocksBookingCatalog,
  buildPreviewQaMultiDateFixture,
  resolveInitialRedRocksShow,
  resolveRedRocksDateSelection,
  searchRedRocksShows,
} from "../lib/shows/redRocksBookingCatalog";
import {
  buildCalendarMonthGrid,
  buildUpcomingSeasonMonths,
  formatCalendarMonthHeading,
  groupShowsByDateKey,
  resolveInitialCalendarMonth,
  shiftCalendarMonth,
} from "../lib/shows/calendarGrid";
import { GET as getSitemapXml } from "../app/sitemap.xml/route";

const TODAY = "2026-11-18";

test("1. Date -> Show and Artist -> Date resolve to the exact same canonical show record", () => {
  const catalog = buildCanonicalRedRocksBookingCatalog(TODAY);
  assert.ok(catalog.length >= 100, `Expected 101+ verified Red Rocks shows, got ${catalog.length}`);

  const byDate = resolveRedRocksDateSelection("2027-03-25", catalog, TODAY);
  assert.equal(byDate.kind, "single_future_show");
  if (byDate.kind !== "single_future_show") throw new Error("Expected single_future_show");

  const byHeadliner = searchRedRocksShows("Porter Robinson", catalog, 5);
  assert.ok(byHeadliner.length >= 2);
  const nightTwo = byHeadliner.find((show) => show.dateKey === "2027-03-25");
  assert.deepEqual(nightTwo, byDate.show);
  assert.equal(nightTwo?.id, "rr-2027-03-25-porter-robinson-b2b-ninajirachi");
  assert.equal(nightTwo?.dateKey, "2027-03-25");
  assert.equal(nightTwo?.showHref, "/shows/rr-2027-03-25-porter-robinson-b2b-ninajirachi");

  // Support artist search also resolves to the same canonical show record
  const bySupport = searchRedRocksShows("Frost Children", catalog, 5);
  assert.equal(bySupport[0]?.id, byDate.show.id);
});

test("2. Multiple shows on one date returns multiple_shows for traveler disambiguation", () => {
  const catalog = buildCanonicalRedRocksBookingCatalog(
    TODAY,
    buildPreviewQaMultiDateFixture(TODAY)
  );
  const res = resolveRedRocksDateSelection("2027-03-27", catalog, TODAY);
  assert.equal(res.kind, "multiple_shows");
  if (res.kind !== "multiple_shows") throw new Error("Expected multiple_shows");
  assert.equal(res.shows.length, 2);
  assert.equal(res.shows[0].id, "rr-2027-03-27-daytime-session-qa");
  assert.equal(res.shows[1].id, "rr-2027-03-27-sidepiece-x-ship-wrek");

  // Initial URL resolution with both date and artist resolves the matching event
  const preselected = resolveInitialRedRocksShow(
    { dateKey: "2027-03-27", artist: "SIDEPIECE X Ship Wrek" },
    catalog,
    TODAY
  );
  assert.equal(preselected.kind, "single_future_show");
  if (preselected.kind === "single_future_show") {
    assert.equal(preselected.show.id, "rr-2027-03-27-sidepiece-x-ship-wrek");
  }
});

test("3. Past shows lead to historical-show state (past_show / past_unlisted_date), never serviceable availability", () => {
  const catalog = buildCanonicalRedRocksBookingCatalog(TODAY);

  // Known 2026 show via date
  const pastByDate = resolveRedRocksDateSelection("2026-07-03", catalog, TODAY);
  assert.equal(pastByDate.kind, "past_show");
  if (pastByDate.kind === "past_show") {
    assert.equal(pastByDate.show.id, "rr-2026-07-03-deadrocks-xii-zeds-dead");
    assert.equal(pastByDate.show.isPastShow, true);
    assert.equal(pastByDate.show.showHref, "/shows/rr-2026-07-03-deadrocks-xii-zeds-dead");
  }

  // Known 2026 show via artist search
  const zedsResults = searchRedRocksShows("Deadrocks XII", catalog, 5);
  assert.ok(zedsResults.length >= 2);
  assert.ok(zedsResults.every((r) => r.isPastShow));
  assert.ok(zedsResults.some((r) => r.id === "rr-2026-07-03-deadrocks-xii-zeds-dead"));

  // Unlisted past date
  const unlistedPast = resolveRedRocksDateSelection("2026-01-15", catalog, TODAY);
  assert.equal(unlistedPast.kind, "past_unlisted_date");
});

test("4. Unknown / unannounced artist or future date returns honest empty / unannounced_date result", () => {
  const catalog = buildCanonicalRedRocksBookingCatalog(TODAY);

  const noMatchSearch = searchRedRocksShows("Daft Punk Unannounced 2029", catalog, 5);
  assert.equal(noMatchSearch.length, 0);

  const unannouncedDate = resolveRedRocksDateSelection("2027-10-19", catalog, TODAY);
  assert.equal(unannouncedDate.kind, "unannounced_date");
});

test("5. Selector component enforces exact labels, accessible combobox, Change show, and zero new indexable search URLs", async () => {
  const selectorSrc = fs.readFileSync(
    path.join(process.cwd(), "components/booking/ParrShowBookingSelector.tsx"),
    "utf8"
  );
  assert.match(selectorSrc, /What date is your show\?/);
  assert.match(selectorSrc, /Search artist or show/);
  assert.match(selectorSrc, /Change show/);
  assert.match(selectorSrc, /role="combobox"/);
  assert.match(selectorSrc, /role="listbox"/);
  assert.match(selectorSrc, /role="option"/);
  assert.match(selectorSrc, /\/red-rocks\/concerts/);
  assert.doesNotMatch(selectorSrc, /\/search\?/);

  const sitemapRes = await getSitemapXml();
  const xml = await sitemapRes.text();
  assert.doesNotMatch(xml, /\?q=|\?search=|\?artist=|\?date=/, "Sitemap must not contain search or filter query URLs");
});

test("6. Unified concert-aware checkout & schedule organism links share canonical show context with zero legacy /find hops", () => {
  const checkoutSrc = fs.readFileSync(
    path.join(process.cwd(), "components/booking/rezdy/ParrNativeRezdyCheckout.tsx"),
    "utf8"
  );
  assert.match(checkoutSrc, /checkout-concert-selector/);
  assert.match(checkoutSrc, /checkout-matched-concert/);
  assert.match(checkoutSrc, /checkout-vehicle-switcher/);
  assert.match(checkoutSrc, /checkout-past-date-banner/);
  assert.match(checkoutSrc, /resolveRedRocksDateSelection/);
  assert.match(checkoutSrc, /searchRedRocksShows/);
  assert.match(checkoutSrc, /showId:\s*activeShow\?\.id/);

  const checkoutPageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/book/[venue]/private/[option]/page.tsx"),
    "utf8"
  );
  assert.match(checkoutPageSrc, /catalog=\{bookingCatalog\}/);
  assert.match(checkoutPageSrc, /initialShowId=\{showIdParam\}/);

  const concertsPageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/red-rocks/concerts/page.tsx"),
    "utf8"
  );
  assert.match(concertsPageSrc, /ParrShowBookingSelector/);
  assert.doesNotMatch(concertsPageSrc, /Verified Nov 11, 2026/);
  assert.doesNotMatch(concertsPageSrc, /November 11, 2026/);
  assert.match(concertsPageSrc, /show:\s*event\.id/);

  const calendarSrc = fs.readFileSync(path.join(process.cwd(), "app/calendar/page.tsx"), "utf8");
  assert.doesNotMatch(calendarSrc, /\/find\?date=/);

  const monthSrc = fs.readFileSync(path.join(process.cwd(), "app/month/red-rocks/page.tsx"), "utf8");
  assert.doesNotMatch(monthSrc, /getEventsCatalog\(2026/);
  assert.doesNotMatch(monthSrc, /href="\/find"/);
});

test("7. Custom Red Rocks calendar grid jumps straight to 2027 concert season with exact show counts and zero raw date inputs on primary booking selectors", () => {
  const catalog = buildCanonicalRedRocksBookingCatalog("2026-12-14");

  // With no selected date in Dec 2026, initial month jumps straight to March 2027 (next upcoming show)
  const initialMonth = resolveInitialCalendarMonth("", catalog, "2026-12-14");
  assert.deepEqual(initialMonth, { year: 2027, month: 3 });
  assert.equal(formatCalendarMonthHeading(initialMonth.year, initialMonth.month), "March 2027");

  // With a selected date, opens directly to that selected date's month
  assert.deepEqual(resolveInitialCalendarMonth("2027-07-04", catalog, "2026-12-14"), {
    year: 2027,
    month: 7,
  });

  // Month shift wraps cleanly across year boundaries
  assert.deepEqual(shiftCalendarMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(shiftCalendarMonth(2027, 12, 1), { year: 2028, month: 1 });

  // March 2027 grid starts on Monday (index 1) and has 31 days in a 7-column padded grid
  const marchGrid = buildCalendarMonthGrid(2027, 3);
  assert.equal(marchGrid.length % 7, 0);
  assert.equal(marchGrid[0], null);
  assert.equal(marchGrid[1]?.dateKey, "2027-03-01");
  assert.equal(marchGrid[1]?.weekday, 1);
  const nonNullDays = marchGrid.filter(Boolean);
  assert.equal(nonNullDays.length, 31);
  assert.equal(nonNullDays[nonNullDays.length - 1]?.dateKey, "2027-03-31");

  // Upcoming 2027 season months summarize all 75 verified 2027 concerts (Mar-Oct)
  const seasonMonths = buildUpcomingSeasonMonths(catalog, "2026-12-14");
  assert.ok(seasonMonths.length >= 8, `Expected 8 season months (Mar-Oct 2027), got ${seasonMonths.length}`);
  assert.equal(seasonMonths[0].monthKey, "2027-03");
  const totalUpcomingShows = seasonMonths.reduce((sum, m) => sum + m.count, 0);
  assert.equal(totalUpcomingShows, 75);

  // Grouping supports multiple shows on the same date cleanly
  const multiCatalog = buildCanonicalRedRocksBookingCatalog(
    "2026-12-14",
    buildPreviewQaMultiDateFixture("2026-12-14")
  );
  const grouped = groupShowsByDateKey(multiCatalog);
  assert.equal(grouped.get("2027-03-27")?.length, 2);

  // Primary selector and checkout now use RedRocksCalendarPicker instead of raw <input type="date">
  const selectorSrc = fs.readFileSync(
    path.join(process.cwd(), "components/booking/ParrShowBookingSelector.tsx"),
    "utf8"
  );
  assert.match(selectorSrc, /RedRocksCalendarPicker/);
  assert.doesNotMatch(selectorSrc, /type="date"/);

  const checkoutSrc = fs.readFileSync(
    path.join(process.cwd(), "components/booking/rezdy/ParrNativeRezdyCheckout.tsx"),
    "utf8"
  );
  assert.match(checkoutSrc, /RedRocksCalendarPicker/);
  assert.doesNotMatch(checkoutSrc, /type="date"/);
});
