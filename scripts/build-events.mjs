import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const SHOWS_DIR = path.join(ROOT, "data", "shows");
const VENUE_REGISTRY_FILE = path.join(ROOT, "data", "venues.registry.json");
const EVENTS_DIR = path.join(ROOT, "data", "snapshots", "events");
const INDEXES_DIR = path.join(ROOT, "data", "snapshots", "indexes");
const ARTISTS_DIR = path.join(ROOT, "data", "snapshots", "artists");
const SEARCH_DIR = path.join(ROOT, "data", "snapshots", "search");
const ASSETS_DIR = path.join(ROOT, "data", "snapshots", "assets");
const PUBLIC_DIR = path.join(ROOT, "public");
const DCC_EVENT_SNAPSHOT_FILE = path.join(EVENTS_DIR, "dcc-master-event-schedule.snapshot.json");
const DCC_CONTRACT = "dcc.master-event-schedule-snapshot.v1";

async function loadValidatedDccRedRocksSnapshotForBuild() {
  const mode = (process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE || "").trim().toLowerCase();
  if (mode === "disabled" || mode === "off" || mode === "false" || mode === "local_fallback") {
    return { snapshot: null, fallbackReason: "disabled_by_env_kill_switch" };
  }
  try {
    const raw = await fs.readFile(DCC_EVENT_SNAPSHOT_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const snap = parsed?.snapshot ?? parsed;
    if (
      !snap ||
      snap.contractVersion !== DCC_CONTRACT ||
      snap.owner !== "dcc" ||
      snap.storageMode !== "neon_postgres" ||
      snap.freshness?.isAuthoritativeLiveStore !== true ||
      snap.freshness?.freshnessState === "stale" ||
      snap.freshness?.freshnessState === "offline_seed" ||
      !Array.isArray(snap.events) ||
      Number(snap.counts?.events ?? -1) !== snap.events.length ||
      Number(snap.counts?.scheduled ?? 0) + Number(snap.counts?.rescheduled ?? 0) < 50
    ) {
      return { snapshot: null, fallbackReason: "dcc_snapshot_failed_acceptance_guards" };
    }
    return { snapshot: snap, fallbackReason: null };
  } catch {
    return { snapshot: null, fallbackReason: "dcc_snapshot_absent" };
  }
}

function mapDccRedRocksRowsForYear(dccSnapshot, targetYear) {
  const yearPrefix = `${targetYear}-`;
  return dccSnapshot.events
    .filter((ev) => ev?.venueSlug === "red-rocks-amphitheatre" && String(ev.currentDateKey || "").startsWith(yearPrefix))
    .map((ev) => {
      const axsRef = Array.isArray(ev.externalProviderRefs)
        ? ev.externalProviderRefs.find((r) => r.provider === "axs")
        : null;
      const expectedLegacyId = eventId("redrocks", ev.currentDateKey, ev.title);
      const legacyId =
        (Array.isArray(ev.compatibilityAliases) && ev.compatibilityAliases.find((a) => a === expectedLegacyId)) ||
        (Array.isArray(ev.compatibilityAliases) && ev.compatibilityAliases.find((a) => a.startsWith(`rr-${ev.currentDateKey}-`))) ||
        expectedLegacyId;
      const artistNames = parseArtists(ev.title, ev.supportRaw || (Array.isArray(ev.supportActs) ? ev.supportActs.join(", ") : ""));
      const headliner = artistNames[0] || ev.title;
      const startAt = ev.startLocal || `${ev.currentDateKey}T19:00:00`;
      const verifiedAt = ev.latestVerifiedAt ? String(ev.latestVerifiedAt).slice(0, 10) : null;
      return {
        id: legacyId,
        dccEventId: ev.eventId,
        source: "dcc_master_schedule",
        sourceId: axsRef?.providerRecordId || null,
        name: ev.title,
        startAt,
        startLocal: startAt,
        venueId: "red-rocks-amphitheatre",
        headliners: [artistId(headliner)],
        artists: artistNames.map(artistId),
        artistNames,
        image: null,
        ticketUrl: ev.primaryTicketUrl || ev.primarySourceUrl || null,
        ...(ev.primarySourceUrl ? { sourceUrl: ev.primarySourceUrl } : {}),
        ...(verifiedAt ? { verifiedAt } : {}),
        dateKey: ev.currentDateKey,
        originalDateKey: ev.originalDateKey || ev.currentDateKey,
        lifecycleStatus: ev.lifecycleStatus || "scheduled",
        scheduleSource: "dcc_master_event_schedule",
        slug: legacyId.startsWith("rr-") ? legacyId.slice(3) : slugify(`${ev.currentDateKey}-${ev.title}`),
      };
    })
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
}

const explicitYearArg = process.argv[2] ? Number(process.argv[2]) : null;

function slugify(input) {
  return String(input)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function artistId(name) {
  return `artist-${slugify(name)}`;
}

function eventId(venueKey, dateKey, name) {
  const prefix = venueKey === "redrocks" ? "rr" : venueKey;
  return `${prefix}-${dateKey}-${slugify(name)}`;
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function validateLedgerRows(rows, venueKey) {
  assert(Array.isArray(rows), `Ledger must be an array for ${venueKey}`);
  const seen = new Set();
  const allowedKeys = new Set([
    "dateKey",
    "title",
    "support",
    "startLocal",
    "sourceUrl",
    "ticketUrl",
    "sourceId",
    "verifiedAt",
  ]);

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    assert(row && typeof row === "object", `Invalid row object for ${venueKey} at index ${i}`);
    const keys = Object.keys(row);
    for (const key of keys) {
      assert(allowedKeys.has(key), `Unexpected key "${key}" for ${venueKey} at index ${i}`);
    }
    assert(typeof row.dateKey === "string", `Missing dateKey for ${venueKey} at index ${i}`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(row.dateKey), `Invalid dateKey "${row.dateKey}" for ${venueKey} at index ${i}`);
    assert(typeof row.title === "string" && row.title.trim().length > 0, `Missing title for ${venueKey} at index ${i}`);
    if (row.support != null) {
      assert(typeof row.support === "string", `support must be string for ${venueKey} at index ${i}`);
    }
    if (row.startLocal != null) {
      assert(
        typeof row.startLocal === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(row.startLocal),
        `Invalid startLocal "${row.startLocal}" for ${venueKey} at index ${i}`
      );
    }
    if (row.sourceUrl != null) {
      assert(
        typeof row.sourceUrl === "string" && /^https:\/\//.test(row.sourceUrl),
        `Invalid sourceUrl "${row.sourceUrl}" for ${venueKey} at index ${i}`
      );
    }
    if (row.ticketUrl != null) {
      assert(
        typeof row.ticketUrl === "string" && /^https:\/\//.test(row.ticketUrl),
        `Invalid ticketUrl "${row.ticketUrl}" for ${venueKey} at index ${i}`
      );
    }
    if (row.sourceId != null) {
      assert(typeof row.sourceId === "string", `sourceId must be string for ${venueKey} at index ${i}`);
    }
    if (row.verifiedAt != null) {
      assert(
        typeof row.verifiedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.verifiedAt),
        `Invalid verifiedAt "${row.verifiedAt}" for ${venueKey} at index ${i}`
      );
    }
    const key = `${row.dateKey}|||${String(row.title).toLowerCase().trim()}`;
    assert(!seen.has(key), `Duplicate show row for ${venueKey} at index ${i}: ${row.dateKey} ${row.title}`);
    seen.add(key);
  }
}

async function loadVenueLedgers(targetYear) {
  const registryRaw = await fs.readFile(VENUE_REGISTRY_FILE, "utf8");
  const registry = JSON.parse(registryRaw);
  assert(Array.isArray(registry), "Venue registry must be an array");
  const venueDefs = registry.map((row, i) => {
    assert(row && typeof row === "object", `Venue registry row must be object at index ${i}`);
    assert(typeof row.key === "string" && row.key.trim(), `Venue registry key missing at index ${i}`);
    assert(typeof row.slug === "string" && row.slug.trim(), `Venue registry slug missing at index ${i}`);
    assert(typeof row.name === "string" && row.name.trim(), `Venue registry name missing at index ${i}`);
    return {
      key: row.key.trim(),
      slug: row.slug.trim(),
      name: row.name.trim(),
    };
  });
  const seenKeys = new Set();
  const seenSlugs = new Set();
  for (const venue of venueDefs) {
    assert(!seenKeys.has(venue.key), `Duplicate venue registry key "${venue.key}"`);
    assert(!seenSlugs.has(venue.slug), `Duplicate venue registry slug "${venue.slug}"`);
    seenKeys.add(venue.key);
    seenSlugs.add(venue.slug);
  }
  const venueByKey = new Map(venueDefs.map((venue) => [venue.key, venue]));

  const dirs = await fs.readdir(SHOWS_DIR, { withFileTypes: true });
  for (const entry of dirs) {
    if (!entry.isDirectory()) continue;
    assert(venueByKey.has(entry.name), `Missing registry entry for ledger directory "${entry.name}"`);
  }

  const ledgers = [];

  for (const venue of venueDefs) {
    const venueKey = venue.key;
    const filePath = path.join(SHOWS_DIR, venueKey, `${targetYear}.json`);
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      validateLedgerRows(parsed, venueKey);
      ledgers.push({
        venueKey,
        venueId: venue.slug,
        venueName: venue.name,
        shows: parsed.map((row) => ({
          date: row.dateKey,
          title: row.title,
          support: row.support || "",
          startLocal: row.startLocal || null,
          sourceUrl: row.sourceUrl || null,
          ticketUrl: row.ticketUrl || null,
          sourceId: row.sourceId || null,
          verifiedAt: row.verifiedAt || null,
        })),
      });
    } catch (err) {
      if (err && String(err).includes("ENOENT")) continue;
      throw err;
    }
  }

  if (ledgers.length === 0) {
    throw new Error(`No venue ledgers found for year ${targetYear} under ${SHOWS_DIR}`);
  }

  return ledgers.sort((a, b) => a.venueKey.localeCompare(b.venueKey));
}

function parseArtists(title, support) {
  const fromTitle = String(title)
    .split(/ with /i)
    .flatMap((chunk, idx) => (idx === 0 ? [chunk] : chunk.split(/,| and /i)))
    .map((x) => x.replace(/\bmore\b/gi, "").trim())
    .filter(Boolean);
  const fromSupport = String(support || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return [...new Set([...fromTitle, ...fromSupport])];
}

function buildEvents(venueKey, venueId, shows, eventYear) {
  return shows
    .filter((show) => String(show.date).startsWith(String(eventYear)))
    .map((show) => {
      const artistNames = parseArtists(show.title, show.support);
      const headliner = artistNames[0] || show.title;
      const startAt = show.startLocal || `${show.date}T19:00:00`;
      const row = {
        id: eventId(venueKey, show.date, show.title),
        source: "snapshot",
        sourceId: show.sourceId || null,
        name: show.title,
        startAt,
        startLocal: startAt,
        venueId,
        headliners: [artistId(headliner)],
        artists: artistNames.map(artistId),
        artistNames,
        image: null,
        ticketUrl: show.ticketUrl || show.sourceUrl || null,
        ...(show.sourceUrl ? { sourceUrl: show.sourceUrl } : {}),
        ...(show.verifiedAt ? { verifiedAt: show.verifiedAt } : {}),
        dateKey: show.date,
        slug: slugify(`${show.date}-${show.title}`),
      };
      return row;
    })
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
}

function buildIndexes(events) {
  const eventsByDate = {};
  const eventsByMonth = {};
  const eventsByVenue = {};
  const artistToEvents = {};
  const artistIndex = {};

  for (const ev of events) {
    eventsByDate[ev.dateKey] = eventsByDate[ev.dateKey] || [];
    eventsByDate[ev.dateKey].push(ev.id);

    const monthKey = String(ev.dateKey).slice(0, 7);
    eventsByMonth[monthKey] = eventsByMonth[monthKey] || [];
    eventsByMonth[monthKey].push(ev.id);

    eventsByVenue[ev.venueId] = eventsByVenue[ev.venueId] || [];
    eventsByVenue[ev.venueId].push(ev.id);

    for (let i = 0; i < ev.artistNames.length; i += 1) {
      const name = ev.artistNames[i];
      const id = ev.artists[i] || artistId(name);
      const key = name.toLowerCase();
      artistIndex[key] = id;
      artistToEvents[id] = artistToEvents[id] || [];
      artistToEvents[id].push(ev.id);
    }
  }

  return { eventsByDate, eventsByMonth, eventsByVenue, artistToEvents, artistIndex };
}

function buildArtists(events) {
  const seen = new Map();
  for (const ev of events) {
    for (let i = 0; i < ev.artistNames.length; i += 1) {
      const name = ev.artistNames[i];
      const id = ev.artists[i] || artistId(name);
      if (!seen.has(id)) {
        seen.set(id, {
          id,
          name,
          image: ev.image || null,
          links: {},
          eventIds: [],
          venueIds: new Set(),
          dateKeys: new Set(),
          coArtists: new Set(),
        });
      }
      const row = seen.get(id);
      row.eventIds.push(ev.id);
      row.venueIds.add(ev.venueId);
      row.dateKeys.add(ev.dateKey);
      for (const coId of ev.artists) {
        if (coId !== id) row.coArtists.add(coId);
      }
    }
  }
  return Array.from(seen.values())
    .map((artist) => {
      const eventIds = [...new Set(artist.eventIds)];
      const dateKeys = [...artist.dateKeys].sort();
      const venueIds = [...artist.venueIds].sort();
      const coArtists = [...artist.coArtists].sort();
      return {
        id: artist.id,
        name: artist.name,
        image: artist.image,
        links: artist.links,
        eventIds,
        venueIds,
        dateKeys,
        showCount: eventIds.length,
        firstDate: dateKeys[0] || null,
        lastDate: dateKeys[dateKeys.length - 1] || null,
        coArtists,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function buildArtistProfileIndex(artists) {
  const byArtistId = {};
  for (const artist of artists) {
    byArtistId[artist.id] = {
      id: artist.id,
      name: artist.name,
      eventIds: artist.eventIds,
      venueIds: artist.venueIds,
      dateKeys: artist.dateKeys,
      showCount: artist.showCount,
      firstDate: artist.firstDate,
      lastDate: artist.lastDate,
      coArtists: artist.coArtists,
    };
  }
  return {
    byArtistId,
    artistIdsByShowCountDesc: artists
      .slice()
      .sort((a, b) => b.showCount - a.showCount || a.name.localeCompare(b.name))
      .map((artist) => artist.id),
  };
}

function buildSearch(events) {
  return events.map((ev) => ({
    eventKey: ev.id,
    title: ev.name,
    artistNames: ev.artistNames,
    venueId: ev.venueId,
    dateKey: ev.dateKey,
    tags: [ev.venueId, ...ev.artistNames].map((x) => String(x).toLowerCase()),
  }));
}

async function findLocalAsset(relNoExt) {
  const exts = [".jpg", ".jpeg", ".png", ".webp", ".avif"];
  for (const ext of exts) {
    const rel = `${relNoExt}${ext}`;
    const full = path.join(PUBLIC_DIR, rel);
    try {
      await fs.access(full);
      return `/${rel.replace(/\\/g, "/")}`;
    } catch {}
  }
  return null;
}

async function buildAssets(events, artists) {
  const eventAssets = {};
  const artistAssets = {};

  await Promise.all(
    events.map(async (ev) => {
      const local = await findLocalAsset(path.join("media", "events", ev.id));
      eventAssets[ev.id] = {
        local,
        remote: ev.image || null,
      };
    })
  );

  await Promise.all(
    artists.map(async (artist) => {
      const local = await findLocalAsset(path.join("media", "artists", artist.id));
      artistAssets[artist.id] = {
        local,
        remote: artist.image || null,
      };
    })
  );

  return { events: eventAssets, artists: artistAssets };
}

async function ensureDirs() {
  await fs.mkdir(EVENTS_DIR, { recursive: true });
  await fs.mkdir(INDEXES_DIR, { recursive: true });
  await fs.mkdir(ARTISTS_DIR, { recursive: true });
  await fs.mkdir(SEARCH_DIR, { recursive: true });
  await fs.mkdir(ASSETS_DIR, { recursive: true });
}

async function writeBundle(stem, events, targetYear, generatedAt) {
  const indexes = buildIndexes(events);
  const artists = buildArtists(events);
  const artistProfiles = buildArtistProfileIndex(artists);
  const search = buildSearch(events);
  const assets = await buildAssets(events, artists);

  const verifiedAtValues = [...new Set(events.map((ev) => ev.verifiedAt).filter(Boolean))];
  const verifiedAt = verifiedAtValues.length === 1 ? verifiedAtValues[0] : undefined;
  const effectiveGeneratedAt = verifiedAt ? `${verifiedAt}T00:00:00.000Z` : generatedAt;

  await Promise.all([
    fs.writeFile(
      path.join(EVENTS_DIR, `${stem}-${targetYear}.json`),
      JSON.stringify(
        {
          generatedAt: effectiveGeneratedAt,
          ...(verifiedAt ? { verifiedAt } : {}),
          year: targetYear,
          events,
        },
        null,
        2
      ) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(INDEXES_DIR, `${stem}-${targetYear}.byDate.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, eventsByDate: indexes.eventsByDate }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(INDEXES_DIR, `${stem}-${targetYear}.byMonth.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, eventsByMonth: indexes.eventsByMonth }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(INDEXES_DIR, `${stem}-${targetYear}.byVenue.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, eventsByVenue: indexes.eventsByVenue }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(INDEXES_DIR, `${stem}-${targetYear}.artists.json`),
      JSON.stringify(
        {
          generatedAt: effectiveGeneratedAt,
          year: targetYear,
          artistToEvents: indexes.artistToEvents,
          artistIndex: indexes.artistIndex,
        },
        null,
        2
      ) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(INDEXES_DIR, `${stem}-${targetYear}.artistProfiles.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, ...artistProfiles }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(ARTISTS_DIR, `${stem}-${targetYear}.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, artists }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(SEARCH_DIR, `${stem}-${targetYear}.search.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, docs: search }, null, 2) + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(ASSETS_DIR, `${stem}-${targetYear}.assets.json`),
      JSON.stringify({ generatedAt: effectiveGeneratedAt, year: targetYear, ...assets }, null, 2) + "\n",
      "utf8"
    ),
  ]);
}

async function discoverLedgerYears() {
  const dirs = await fs.readdir(SHOWS_DIR, { withFileTypes: true });
  const years = new Set();
  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    const files = await fs.readdir(path.join(SHOWS_DIR, dir.name));
    for (const file of files) {
      const m = file.match(/^(\d{4})\.json$/);
      if (m) years.add(Number(m[1]));
    }
  }
  return Array.from(years).sort((a, b) => a - b);
}

async function buildYear(targetYear, generatedAt, dccState) {
  const ledgers = await loadVenueLedgers(targetYear);
  const eventsByVenueKey = {};
  for (const ledger of ledgers) {
    if (ledger.venueKey === "redrocks" && dccState?.snapshot) {
      const dccRows = mapDccRedRocksRowsForYear(dccState.snapshot, targetYear);
      if (dccRows.length > 0) {
        eventsByVenueKey[ledger.venueKey] = dccRows;
        console.log(
          `[build-events] redrocks ${targetYear}: using authoritative DCC Master Event Schedule (${dccState.snapshot.snapshotId}, ${dccRows.length} events).`,
        );
        continue;
      }
    }
    if (ledger.venueKey === "redrocks") {
      console.log(
        `[build-events] redrocks ${targetYear}: using preserved local fallback ledger data/shows/redrocks/${targetYear}.json (${dccState?.fallbackReason || "fallback"}).`,
      );
    }
    eventsByVenueKey[ledger.venueKey] = buildEvents(ledger.venueKey, ledger.venueId, ledger.shows, targetYear).map(
      (ev) => ({ ...ev, scheduleSource: "local_fallback_ledger" }),
    );
  }

  const allEvents = Object.values(eventsByVenueKey)
    .flat()
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));

  await Promise.all([
    ...ledgers.map((ledger) => writeBundle(ledger.venueKey, eventsByVenueKey[ledger.venueKey], targetYear, generatedAt)),
    writeBundle("all", allEvents, targetYear, generatedAt),
  ]);

  console.log(`Built ${allEvents.length} events across ${ledgers.length} venue ledgers for ${targetYear}.`);
}

async function main() {
  const targetYears = explicitYearArg ? [explicitYearArg] : await discoverLedgerYears();
  const generatedAt = new Date().toISOString();
  await ensureDirs();
  const dccState = await loadValidatedDccRedRocksSnapshotForBuild();

  for (const targetYear of targetYears) {
    await buildYear(targetYear, generatedAt, dccState);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
