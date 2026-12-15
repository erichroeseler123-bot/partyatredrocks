import fs from "node:fs";
import path from "node:path";
import type { EventLifecycleStatus, NormalizedEvent } from "@/lib/events/schema";
import { dedupeAndSortEvents } from "@/lib/events/upcomingSelector";

/**
 * Party at Red Rocks — Unified DCC Master Event Schedule Cache Reader
 * (`dcc.master-event-schedule-snapshot.v1`)
 *
 * Mirrors Cruise Promenade's `src/lib/dcc-master-schedule-cache.ts` synchronization pattern:
 * - Reads the single synced local snapshot (`data/snapshots/events/dcc-master-event-schedule.snapshot.json`)
 *   fetched from DCC's authoritative `GET /api/v1/events/master-schedule/snapshot?venue=red-rocks-amphitheatre`.
 * - Enforces all 6 fail-closed consumer acceptance guards before overriding PARR's local fallback:
 *   1. `contractVersion === "dcc.master-event-schedule-snapshot.v1"` and `owner === "dcc"`
 *   2. `storageMode === "neon_postgres"` and `freshness.isAuthoritativeLiveStore === true`
 *   3. `freshness.freshnessState !== "stale"`
 *   4. Future-event safety floor (`counts.scheduled + counts.rescheduled >= 50`)
 *   5. Every event has valid opaque `eventId`, valid `currentDateKey`, and `venueSlug === "red-rocks-amphitheatre"`
 *   6. Structural count integrity (`counts.events === events.length`)
 * - Kill-switch: set `PARR_DCC_MASTER_EVENT_SCHEDULE_MODE=disabled` to revert immediately to the
 *   explicitly preserved local fallback (`data/shows/redrocks/*.json` / local snapshots).
 * - Never touches Rezdy, payments, vehicle inventory, pricing, or booking checkout.
 */

export const DCC_MASTER_EVENT_SCHEDULE_CONTRACT = "dcc.master-event-schedule-snapshot.v1" as const;
export const DCC_MASTER_EVENT_SCHEDULE_SNAPSHOT_REL_PATH = path.join(
  "data",
  "snapshots",
  "events",
  "dcc-master-event-schedule.snapshot.json",
);
export const MIN_ACTIVE_FUTURE_EVENTS_FLOOR = 50;

const OPAQUE_EVENT_ID_RE = /^dcc:event:[a-f0-9]{24}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface DccMasterEventExternalRef {
  provider: string;
  providerRecordId: string;
  sourceUrl: string | null;
  ticketUrl: string | null;
  firstSeenAt: string;
  lastVerifiedAt: string | null;
}

export interface DccMasterEventSnapshotRow {
  eventId: string;
  venueId: string;
  venueSlug: string;
  eventCategory: string;
  title: string;
  headlinerNames: string[];
  supportActs: string[];
  supportRaw: string | null;
  doorsLocal: string | null;
  startLocal: string | null;
  timezone: string;
  currentDateKey: string;
  originalDateKey: string;
  previousDateKeys: string[];
  lifecycleStatus: EventLifecycleStatus;
  statusReason: string | null;
  statusVerifiedAt: string | null;
  statusEvidenceUrl: string | null;
  listingObservationState: string;
  authorityTier: string;
  primarySourceUrl: string | null;
  primaryTicketUrl: string | null;
  compatibilityAliases: string[];
  externalProviderRefs: DccMasterEventExternalRef[];
  latestVerifiedAt: string | null;
}

export interface DccMasterEventScheduleSnapshot {
  contractVersion: typeof DCC_MASTER_EVENT_SCHEDULE_CONTRACT;
  owner: "dcc";
  snapshotId: string;
  generatedAt: string;
  storageMode: "neon_postgres" | "in_memory_fallback";
  freshness: {
    isAuthoritativeLiveStore: boolean;
    fallbackReason: string;
    freshnessState: "fresh" | "aging" | "stale" | "offline_seed";
    seedImportedAt: string | null;
    latestActiveEventVerifiedAt: string | null;
    maxActiveVerificationAgeDays: number | null;
  };
  counts: {
    venues: number;
    events: number;
    scheduled: number;
    postponed: number;
    rescheduled: number;
    cancelled: number;
    completed: number;
    pastUnverified: number;
    verifiedWithProviderId: number;
    multiEventDays: number;
  };
  venues: Array<{
    venueId: string;
    venueSlug: string;
    name: string;
  }>;
  events: DccMasterEventSnapshotRow[];
}

export interface DccSnapshotAcceptanceResult {
  accepted: boolean;
  reasons: string[];
}

export interface RedRocksScheduleSourceStatus {
  activeSource: "dcc_master_event_schedule" | "local_fallback_ledger";
  fallbackPreserved: true;
  fallbackLedgerFiles: string[];
  fallbackReason: string | null;
  snapshotId: string | null;
  generatedAt: string | null;
  freshnessState: string | null;
  storageMode: string | null;
  eventCount: number;
}

let snapshotOverrideForTests: DccMasterEventScheduleSnapshot | null | undefined = undefined;
let cachedDiskSnapshot: { mtimeMs: number; snapshot: DccMasterEventScheduleSnapshot } | null = null;

export function setDccMasterEventScheduleSnapshotOverrideForTests(
  snapshot: DccMasterEventScheduleSnapshot | null | undefined,
): void {
  snapshotOverrideForTests = snapshot;
}

export function isDccMasterEventScheduleDisabledByEnv(): boolean {
  const mode = (process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE || "").trim().toLowerCase();
  return mode === "disabled" || mode === "off" || mode === "false" || mode === "local_fallback";
}

function slugify(input = ""): string {
  return String(input)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function parseArtists(title: string, supportRaw: string | null, supportActs: string[]): string[] {
  const fromTitle = String(title)
    .split(/ with /i)
    .flatMap((chunk, idx) => (idx === 0 ? [chunk] : chunk.split(/,| and /i)))
    .map((x) => x.replace(/\bmore\b/gi, "").trim())
    .filter(Boolean);
  const fromSupport =
    supportRaw && supportRaw.trim()
      ? supportRaw
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
      : supportActs.map((x) => x.trim()).filter(Boolean);
  return Array.from(new Set([...fromTitle, ...fromSupport]));
}

/**
 * Evaluates all 6 fail-closed consumer acceptance guards from
 * `PARR_READONLY_CONSUMPTION_AND_PARITY_PLAN.md`.
 */
export function evaluateDccMasterEventScheduleAcceptance(
  raw: unknown,
): DccSnapshotAcceptanceResult {
  const reasons: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { accepted: false, reasons: ["snapshot_not_an_object"] };
  }
  const snap = raw as Partial<DccMasterEventScheduleSnapshot>;

  // Guard 1: Contract & owner
  if (snap.contractVersion !== DCC_MASTER_EVENT_SCHEDULE_CONTRACT) {
    reasons.push(`unsupported_contract:${String(snap.contractVersion)}`);
  }
  if (snap.owner !== "dcc") {
    reasons.push(`unexpected_owner:${String(snap.owner)}`);
  }

  // Guard 2: Authoritative live Neon Postgres store only (never offline_seed in production)
  if (snap.storageMode !== "neon_postgres") {
    reasons.push(`non_authoritative_storage_mode:${String(snap.storageMode)}`);
  }
  if (snap.freshness?.isAuthoritativeLiveStore !== true) {
    reasons.push("freshness_not_authoritative_live_store");
  }

  // Guard 3: Freshness must not be stale or offline_seed
  if (
    !snap.freshness?.freshnessState ||
    snap.freshness.freshnessState === "stale" ||
    snap.freshness.freshnessState === "offline_seed"
  ) {
    reasons.push(`unacceptable_freshness_state:${String(snap.freshness?.freshnessState)}`);
  }

  // Guard 4: Future-event safety floor
  const activeFutureCount =
    Number(snap.counts?.scheduled ?? 0) + Number(snap.counts?.rescheduled ?? 0);
  if (activeFutureCount < MIN_ACTIVE_FUTURE_EVENTS_FLOOR) {
    reasons.push(
      `below_future_event_floor:${activeFutureCount}<${MIN_ACTIVE_FUTURE_EVENTS_FLOOR}`,
    );
  }

  // Guard 5 & 6: Event rows & structural count integrity
  if (!Array.isArray(snap.events)) {
    reasons.push("missing_events_array");
    return { accepted: false, reasons };
  }
  if (Number(snap.counts?.events ?? -1) !== snap.events.length) {
    reasons.push(`count_mismatch:${String(snap.counts?.events)}!=${snap.events.length}`);
  }

  const seenIds = new Set<string>();
  for (const ev of snap.events) {
    if (!ev || typeof ev.eventId !== "string" || !OPAQUE_EVENT_ID_RE.test(ev.eventId)) {
      reasons.push(`invalid_event_id:${String(ev?.eventId)}`);
      break;
    }
    if (seenIds.has(ev.eventId)) {
      reasons.push(`duplicate_event_id:${ev.eventId}`);
      break;
    }
    seenIds.add(ev.eventId);
    if (typeof ev.currentDateKey !== "string" || !ISO_DATE_RE.test(ev.currentDateKey)) {
      reasons.push(`invalid_date_key:${ev.eventId}`);
      break;
    }
    if (ev.venueSlug !== "red-rocks-amphitheatre") {
      reasons.push(`unexpected_venue_slug:${ev.venueSlug}`);
      break;
    }
  }

  return { accepted: reasons.length === 0, reasons };
}

function readSnapshotFromDisk(repoRoot = process.cwd()): DccMasterEventScheduleSnapshot | null {
  if (snapshotOverrideForTests !== undefined) {
    return snapshotOverrideForTests;
  }

  const snapshotPath = path.join(repoRoot, DCC_MASTER_EVENT_SCHEDULE_SNAPSHOT_REL_PATH);
  try {
    const stat = fs.statSync(snapshotPath);
    if (cachedDiskSnapshot && cachedDiskSnapshot.mtimeMs === stat.mtimeMs) {
      return cachedDiskSnapshot.snapshot;
    }
    const parsed = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as
      | DccMasterEventScheduleSnapshot
      | { snapshot?: DccMasterEventScheduleSnapshot };
    const snap =
      "snapshot" in parsed && parsed.snapshot && typeof parsed.snapshot === "object"
        ? parsed.snapshot
        : (parsed as DccMasterEventScheduleSnapshot);
    cachedDiskSnapshot = { mtimeMs: stat.mtimeMs, snapshot: snap };
    return snap;
  } catch {
    return null;
  }
}

export function mapDccEventToParrNormalizedEvent(
  ev: DccMasterEventSnapshotRow,
): NormalizedEvent {
  const expectedCurrentLegacyId = `rr-${ev.currentDateKey}-${slugify(ev.title)}`;
  const legacyId =
    ev.compatibilityAliases.find((a) => a === expectedCurrentLegacyId) ||
    ev.compatibilityAliases.find((a) => a.startsWith(`rr-${ev.currentDateKey}-`)) ||
    expectedCurrentLegacyId;
  const legacySlug = legacyId.startsWith("rr-")
    ? legacyId.slice(3)
    : slugify(`${ev.currentDateKey}-${ev.title}`);

  const axsRef = ev.externalProviderRefs.find((r) => r.provider === "axs");
  const artistNames = parseArtists(ev.title, ev.supportRaw, ev.supportActs);
  const headliner = artistNames[0] || ev.title;
  const artistIds = artistNames.map((name) => `artist-${slugify(name) || "unknown"}`);
  const startLocal = ev.startLocal || `${ev.currentDateKey}T19:00:00`;
  const verifiedAt = ev.latestVerifiedAt ? ev.latestVerifiedAt.slice(0, 10) : null;

  return {
    id: legacyId,
    dccEventId: ev.eventId,
    source: "dcc_master_schedule",
    sourceId: axsRef?.providerRecordId ?? null,
    name: ev.title,
    startAt: startLocal,
    startLocal,
    venueId: "red-rocks-amphitheatre",
    headliners: [artistIds[0] || `artist-${slugify(headliner) || "unknown"}`],
    artists: artistIds,
    artistNames,
    image: null,
    ticketUrl: ev.primaryTicketUrl || ev.primarySourceUrl || null,
    ...(ev.primarySourceUrl ? { sourceUrl: ev.primarySourceUrl } : {}),
    ...(verifiedAt ? { verifiedAt } : {}),
    dateKey: ev.currentDateKey,
    originalDateKey: ev.originalDateKey,
    lifecycleStatus: ev.lifecycleStatus,
    scheduleSource: "dcc_master_event_schedule",
    slug: legacySlug,
  };
}

export function getRedRocksScheduleSourceStatus(
  repoRoot = process.cwd(),
): RedRocksScheduleSourceStatus {
  const fallbackLedgerFiles = [
    "data/shows/redrocks/2026.json",
    "data/shows/redrocks/2027.json",
  ];

  if (isDccMasterEventScheduleDisabledByEnv()) {
    return {
      activeSource: "local_fallback_ledger",
      fallbackPreserved: true,
      fallbackLedgerFiles,
      fallbackReason: "disabled_by_env_kill_switch",
      snapshotId: null,
      generatedAt: null,
      freshnessState: null,
      storageMode: null,
      eventCount: 0,
    };
  }

  const snap = readSnapshotFromDisk(repoRoot);
  if (!snap) {
    return {
      activeSource: "local_fallback_ledger",
      fallbackPreserved: true,
      fallbackLedgerFiles,
      fallbackReason: "dcc_snapshot_file_missing",
      snapshotId: null,
      generatedAt: null,
      freshnessState: null,
      storageMode: null,
      eventCount: 0,
    };
  }

  const acceptance = evaluateDccMasterEventScheduleAcceptance(snap);
  if (!acceptance.accepted) {
    return {
      activeSource: "local_fallback_ledger",
      fallbackPreserved: true,
      fallbackLedgerFiles,
      fallbackReason: `dcc_snapshot_rejected:${acceptance.reasons.join(",")}`,
      snapshotId: snap.snapshotId ?? null,
      generatedAt: snap.generatedAt ?? null,
      freshnessState: snap.freshness?.freshnessState ?? null,
      storageMode: snap.storageMode ?? null,
      eventCount: Array.isArray(snap.events) ? snap.events.length : 0,
    };
  }

  return {
    activeSource: "dcc_master_event_schedule",
    fallbackPreserved: true,
    fallbackLedgerFiles,
    fallbackReason: null,
    snapshotId: snap.snapshotId,
    generatedAt: snap.generatedAt,
    freshnessState: snap.freshness.freshnessState,
    storageMode: snap.storageMode,
    eventCount: snap.events.length,
  };
}

/**
 * Returns authoritative DCC Red Rocks events for `year` if the synced snapshot passes
 * all 6 acceptance guards; returns `null` so callers transparently use the preserved
 * local fallback ledger (`data/shows/redrocks/<year>.json` / local snapshots).
 */
export function getRedRocksDccMasterScheduleEventsForYear(
  year: number,
  repoRoot = process.cwd(),
): NormalizedEvent[] | null {
  if (isDccMasterEventScheduleDisabledByEnv()) {
    return null;
  }
  const snap = readSnapshotFromDisk(repoRoot);
  if (!snap) return null;
  const acceptance = evaluateDccMasterEventScheduleAcceptance(snap);
  if (!acceptance.accepted) {
    return null;
  }

  const yearPrefix = `${year}-`;
  const matching = snap.events
    .filter((ev) => ev.currentDateKey.startsWith(yearPrefix))
    .map(mapDccEventToParrNormalizedEvent);

  if (matching.length === 0) {
    return null;
  }
  return dedupeAndSortEvents(matching);
}
