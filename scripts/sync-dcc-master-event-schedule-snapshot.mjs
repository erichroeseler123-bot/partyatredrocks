#!/usr/bin/env node
/**
 * Syncs Party at Red Rocks' single local DCC Master Event Schedule cache
 * (`data/snapshots/events/dcc-master-event-schedule.snapshot.json`) from DCC's authoritative API
 * (`GET /api/v1/events/master-schedule/snapshot?venue=red-rocks-amphitheatre`).
 *
 * Follows the established Cruise Promenade synchronization pattern:
 * - Conditional HTTP `If-None-Match` (ETag) support -> skips disk writes cleanly on `304 Not Modified`.
 * - Enforces all 6 fail-closed consumer acceptance guards (`dcc.master-event-schedule-snapshot.v1`,
 *   `owner === "dcc"`, `storageMode === "neon_postgres"`, `isAuthoritativeLiveStore === true`,
 *   non-stale freshness, future-event floor >= 50, valid opaque IDs & count integrity).
 * - Built-in parity gate against PARR's preserved local fallback ledgers
 *   (`data/shows/redrocks/2026.json` + `data/shows/redrocks/2027.json`).
 * - Never deletes or modifies PARR's preserved local fallback ledgers.
 *
 * Usage:
 *   node scripts/sync-dcc-master-event-schedule-snapshot.mjs                  # fetch from DCC API & write if valid + parity passes
 *   node scripts/sync-dcc-master-event-schedule-snapshot.mjs --from-file <p>  # load local DCC export JSON instead of HTTP
 *   node scripts/sync-dcc-master-event-schedule-snapshot.mjs --check          # validate committed snapshot integrity
 *   node scripts/sync-dcc-master-event-schedule-snapshot.mjs --parity         # print parity report against preserved local fallback
 *   node scripts/sync-dcc-master-event-schedule-snapshot.mjs --allow-partial  # allow writing when new/rescheduled/cancelled shows diverge from static fallback
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SNAPSHOT_PATH = path.join(
  REPO_ROOT,
  "data",
  "snapshots",
  "events",
  "dcc-master-event-schedule.snapshot.json",
);
const CONTRACT_VERSION = "dcc.master-event-schedule-snapshot.v1";
const DCC_API_BASE = (
  process.env.DCC_API_BASE_URL || "https://destinationcommandcenter.com"
).replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 30_000;
const MIN_FUTURE_EVENTS_FLOOR = 50;
const OPAQUE_EVENT_ID_RE = /^dcc:event:[a-f0-9]{24}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getArgValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1) return null;
  return args[idx + 1] ? String(args[idx + 1]).trim() : null;
}

function slugify(input = "") {
  return String(input)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function validateMasterEventScheduleSnapshot(raw) {
  const violations = [];
  if (!raw || typeof raw !== "object") {
    return { valid: false, violations: ["Snapshot payload is not a JSON object."] };
  }
  if (raw.contractVersion !== CONTRACT_VERSION) {
    violations.push(`Unsupported contractVersion: ${String(raw.contractVersion)}`);
  }
  if (raw.owner !== "dcc") {
    violations.push(`Unexpected owner: ${String(raw.owner)}`);
  }
  if (raw.storageMode !== "neon_postgres") {
    violations.push(`Non-authoritative storageMode: ${String(raw.storageMode)}`);
  }
  if (raw.freshness?.isAuthoritativeLiveStore !== true) {
    violations.push("Snapshot freshness.isAuthoritativeLiveStore must be true.");
  }
  if (
    !raw.freshness?.freshnessState ||
    raw.freshness.freshnessState === "stale" ||
    raw.freshness.freshnessState === "offline_seed"
  ) {
    violations.push(`Unacceptable freshnessState: ${String(raw.freshness?.freshnessState)}`);
  }

  const activeFuture =
    Number(raw.counts?.scheduled ?? 0) + Number(raw.counts?.rescheduled ?? 0);
  if (activeFuture < MIN_FUTURE_EVENTS_FLOOR) {
    violations.push(
      `Active future event count (${activeFuture}) below safety floor (${MIN_FUTURE_EVENTS_FLOOR}).`,
    );
  }

  if (!Array.isArray(raw.events)) {
    violations.push("Missing events array.");
    return { valid: false, violations };
  }
  if (Number(raw.counts?.events ?? -1) !== raw.events.length) {
    violations.push(`counts.events (${raw.counts?.events}) !== events.length (${raw.events.length}).`);
  }

  const seenIds = new Set();
  for (const ev of raw.events) {
    if (!ev || typeof ev.eventId !== "string" || !OPAQUE_EVENT_ID_RE.test(ev.eventId)) {
      violations.push(`Invalid eventId: ${String(ev?.eventId)}`);
      break;
    }
    if (seenIds.has(ev.eventId)) {
      violations.push(`Duplicate eventId: ${ev.eventId}`);
      break;
    }
    seenIds.add(ev.eventId);
    if (typeof ev.currentDateKey !== "string" || !ISO_DATE_RE.test(ev.currentDateKey)) {
      violations.push(`Invalid currentDateKey for ${ev.eventId}`);
      break;
    }
    if (ev.venueSlug !== "red-rocks-amphitheatre") {
      violations.push(`Unexpected venueSlug "${ev.venueSlug}" for ${ev.eventId}`);
      break;
    }
  }

  return { valid: violations.length === 0, violations };
}

export function loadParrLocalFallbackBaseline(repoRoot = REPO_ROOT) {
  const redRocksDir = path.join(repoRoot, "data", "shows", "redrocks");
  const rows = [];
  for (const year of [2026, 2027]) {
    const filePath = path.join(redRocksDir, `${year}.json`);
    if (!fs.existsSync(filePath)) continue;
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!Array.isArray(parsed)) continue;
    for (const r of parsed) {
      rows.push({
        year,
        dateKey: String(r.dateKey || "").trim(),
        title: String(r.title || "").trim(),
        startLocal: typeof r.startLocal === "string" ? r.startLocal.trim() : null,
        sourceUrl: typeof r.sourceUrl === "string" ? r.sourceUrl.trim() : null,
        ticketUrl: typeof r.ticketUrl === "string" ? r.ticketUrl.trim() : null,
        sourceId: typeof r.sourceId === "string" ? r.sourceId.trim() : null,
        verifiedAt: typeof r.verifiedAt === "string" ? r.verifiedAt.trim() : null,
      });
    }
  }
  return rows;
}

export function evaluateParityAgainstLocalFallback(snapshot, baselineRows) {
  const byAlias = new Map();
  const byAxsId = new Map();

  for (const ev of snapshot.events || []) {
    for (const alias of ev.compatibilityAliases || []) {
      byAlias.set(alias, ev);
    }
    for (const ref of ev.externalProviderRefs || []) {
      if (ref.provider === "axs" && ref.providerRecordId) {
        byAxsId.set(ref.providerRecordId, ev);
      }
    }
  }

  const missingRows = [];
  const provenanceMismatches = [];
  let sourceIdTotal = 0;
  let sourceIdMatched = 0;

  for (const row of baselineRows) {
    const legacyId = `rr-${row.dateKey}-${slugify(row.title)}`;
    const matched = (row.sourceId ? byAxsId.get(row.sourceId) : null) || byAlias.get(legacyId) || null;
    if (row.sourceId) {
      sourceIdTotal += 1;
      if (byAxsId.has(row.sourceId)) sourceIdMatched += 1;
    }
    if (!matched) {
      missingRows.push(`${row.dateKey}|${row.title}`);
      continue;
    }
    if (row.sourceUrl && matched.primarySourceUrl !== row.sourceUrl) {
      provenanceMismatches.push(`${legacyId}: sourceUrl mismatch`);
    }
    if (row.ticketUrl && matched.primaryTicketUrl !== row.ticketUrl) {
      provenanceMismatches.push(`${legacyId}: ticketUrl mismatch`);
    }
  }

  const matchedCount = baselineRows.length - missingRows.length;
  const coveragePercent =
    baselineRows.length === 0
      ? 100
      : Number(((matchedCount / baselineRows.length) * 100).toFixed(2));

  return {
    snapshotId: snapshot.snapshotId,
    passed: missingRows.length === 0 && provenanceMismatches.length === 0,
    baselineTotal: baselineRows.length,
    baselineMatched: matchedCount,
    coveragePercent,
    sourceIdTotal,
    sourceIdMatched,
    missingRows,
    provenanceMismatches,
  };
}

function readExistingSnapshot() {
  if (!fs.existsSync(SNAPSHOT_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
  } catch {
    return null;
  }
}

async function fetchSnapshotFromDccApi(existingSnapshotId) {
  const url = new URL(`${DCC_API_BASE}/api/v1/events/master-schedule/snapshot`);
  url.searchParams.set("venue", "red-rocks-amphitheatre");

  const headers = {
    accept: "application/json",
    "user-agent": "PartyAtRedRocks/1.1 (+https://www.partyatredrocks.com)",
  };
  if (existingSnapshotId && existingSnapshotId !== "dcc-evsched-uninitialized") {
    headers["if-none-match"] = `"${existingSnapshotId}"`;
  }

  const res = await fetch(url.toString(), {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (res.status === 304) {
    return { notModified: true, snapshot: null };
  }
  if (!res.ok) {
    throw new Error(
      `DCC master event schedule snapshot request failed: HTTP ${res.status} ${res.statusText}`,
    );
  }
  const body = await res.json();
  const snapshot = body?.snapshot ?? body;
  return { notModified: false, snapshot };
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  const parityOnly = args.includes("--parity");
  const allowPartial = args.includes("--allow-partial");
  const fromFile = getArgValue(args, "--from-file");

  const existing = readExistingSnapshot();

  if (checkOnly || parityOnly) {
    if (!existing) {
      throw new Error(`Committed DCC snapshot missing at ${SNAPSHOT_PATH}`);
    }
    const validation = validateMasterEventScheduleSnapshot(existing);
    if (!validation.valid) {
      throw new Error(`Snapshot integrity check failed: ${validation.violations.join("; ")}`);
    }
    const baseline = loadParrLocalFallbackBaseline(REPO_ROOT);
    const parity = evaluateParityAgainstLocalFallback(existing, baseline);
    console.log(
      JSON.stringify(
        {
          ok: true,
          snapshotId: existing.snapshotId,
          storageMode: existing.storageMode,
          freshness: existing.freshness,
          counts: existing.counts,
          parity,
        },
        null,
        2,
      ),
    );
    if (parityOnly && !parity.passed && !allowPartial) {
      process.exit(1);
    }
    return;
  }

  let candidateSnapshot = null;
  if (fromFile) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(fromFile), "utf8"));
    candidateSnapshot = raw?.snapshot ?? raw;
  } else {
    const fetched = await fetchSnapshotFromDccApi(existing?.snapshotId ?? null);
    if (fetched.notModified) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            status: "not_modified_304",
            snapshotId: existing?.snapshotId ?? null,
          },
          null,
          2,
        ),
      );
      return;
    }
    candidateSnapshot = fetched.snapshot;
  }

  const validation = validateMasterEventScheduleSnapshot(candidateSnapshot);
  if (!validation.valid) {
    throw new Error(
      `Refusing to write invalid DCC event schedule snapshot: ${validation.violations.join("; ")}`,
    );
  }

  const baseline = loadParrLocalFallbackBaseline(REPO_ROOT);
  const parity = evaluateParityAgainstLocalFallback(candidateSnapshot, baseline);
  if (!parity.passed && !allowPartial) {
    throw new Error(
      `Refusing to write DCC snapshot below 100% parity with preserved local fallback (missing=${parity.missingRows.length}, mismatches=${parity.provenanceMismatches.length}). Pass --allow-partial only after confirming deliberate venue removals.`,
    );
  }

  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(candidateSnapshot, null, 2) + "\n", "utf8");
  console.log(
    JSON.stringify(
      {
        ok: true,
        status: "synced",
        snapshotPath: path.relative(REPO_ROOT, SNAPSHOT_PATH),
        snapshotId: candidateSnapshot.snapshotId,
        storageMode: candidateSnapshot.storageMode,
        freshness: candidateSnapshot.freshness,
        counts: candidateSnapshot.counts,
        parity,
      },
      null,
      2,
    ),
  );
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  main().catch((err) => {
    console.error("[sync-dcc-master-event-schedule] FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
