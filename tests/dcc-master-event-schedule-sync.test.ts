import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DCC_MASTER_EVENT_SCHEDULE_CONTRACT,
  DCC_MASTER_EVENT_SCHEDULE_SNAPSHOT_REL_PATH,
  evaluateDccMasterEventScheduleAcceptance,
  getRedRocksDccMasterScheduleEventsForYear,
  getRedRocksScheduleSourceStatus,
  setDccMasterEventScheduleSnapshotOverrideForTests,
  type DccMasterEventScheduleSnapshot,
} from "@/lib/events/dccMasterEventScheduleCache";
import { getEventsCatalog, getUpcomingEventsCatalog } from "@/lib/events/getCatalog";

function loadCommittedDccSnapshot(): DccMasterEventScheduleSnapshot {
  const abs = path.join(process.cwd(), DCC_MASTER_EVENT_SCHEDULE_SNAPSHOT_REL_PATH);
  return JSON.parse(fs.readFileSync(abs, "utf8")) as DccMasterEventScheduleSnapshot;
}

test("committed DCC Master Event Schedule snapshot passes all 6 acceptance guards and preserves 100% Red Rocks parity", async () => {
  setDccMasterEventScheduleSnapshotOverrideForTests(undefined);
  const status = getRedRocksScheduleSourceStatus();
  assert.equal(status.activeSource, "dcc_master_event_schedule");
  assert.equal(status.fallbackPreserved, true);
  assert.equal(status.storageMode, "neon_postgres");
  assert.equal(status.freshnessState, "fresh");
  assert.equal(status.eventCount, 133);

  // Preserved local fallback ledgers remain intact on disk
  assert.equal(fs.existsSync(path.join(process.cwd(), "data/shows/redrocks/2026.json")), true);
  assert.equal(fs.existsSync(path.join(process.cwd(), "data/shows/redrocks/2027.json")), true);

  const events2026 = await getEventsCatalog(2026, "redrocks");
  const events2027 = await getEventsCatalog(2027, "redrocks");
  assert.equal(events2026.length, 58);
  assert.equal(events2027.length, 75);
  assert.equal(events2027.every((e) => e.scheduleSource === "dcc_master_event_schedule"), true);
  assert.equal(events2027.every((e) => Boolean(e.dccEventId?.startsWith("dcc:event:"))), true);

  // Multi-event same-day preserved (2027-08-15 Lenny Pearce Morning & Evening)
  const aug15 = events2027.filter((e) => e.dateKey === "2027-08-15");
  assert.equal(aug15.length, 2);
  assert.notEqual(aug15[0].dccEventId, aug15[1].dccEventId);
  assert.equal(aug15[0].startLocal, "2027-08-15T10:30:00");
  assert.equal(aug15[1].startLocal, "2027-08-15T17:30:00");
});

test("fail-closed acceptance guards reject offline_seed, stale, and truncated snapshots and fall back cleanly to local ledger", async () => {
  const valid = loadCommittedDccSnapshot();

  // 1. Offline seed rejected
  const offlineSeed: DccMasterEventScheduleSnapshot = {
    ...valid,
    storageMode: "in_memory_fallback",
    freshness: {
      ...valid.freshness,
      isAuthoritativeLiveStore: false,
      freshnessState: "offline_seed",
    },
  };
  assert.equal(evaluateDccMasterEventScheduleAcceptance(offlineSeed).accepted, false);

  // 2. Stale snapshot rejected
  const staleSnap: DccMasterEventScheduleSnapshot = {
    ...valid,
    freshness: {
      ...valid.freshness,
      freshnessState: "stale",
    },
  };
  assert.equal(evaluateDccMasterEventScheduleAcceptance(staleSnap).accepted, false);

  // 3. Truncated future-event floor rejected
  const truncatedSnap: DccMasterEventScheduleSnapshot = {
    ...valid,
    counts: {
      ...valid.counts,
      scheduled: 12,
      rescheduled: 0,
    },
  };
  assert.equal(evaluateDccMasterEventScheduleAcceptance(truncatedSnap).accepted, false);

  // When snapshot is rejected, runtime transparently serves preserved local fallback
  try {
    setDccMasterEventScheduleSnapshotOverrideForTests(offlineSeed);
    const status = getRedRocksScheduleSourceStatus();
    assert.equal(status.activeSource, "local_fallback_ledger");
    assert.equal(status.fallbackPreserved, true);
    assert.ok(status.fallbackReason?.startsWith("dcc_snapshot_rejected:"));

    const fallback2027 = await getEventsCatalog(2027, "redrocks");
    assert.equal(fallback2027.length, 75);
    assert.equal(getRedRocksDccMasterScheduleEventsForYear(2027), null);
  } finally {
    setDccMasterEventScheduleSnapshotOverrideForTests(undefined);
  }
});

test("kill-switch PARR_DCC_MASTER_EVENT_SCHEDULE_MODE=disabled reverts immediately to local fallback", async () => {
  const prev = process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE;
  try {
    process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE = "disabled";
    const status = getRedRocksScheduleSourceStatus();
    assert.equal(status.activeSource, "local_fallback_ledger");
    assert.equal(status.fallbackReason, "disabled_by_env_kill_switch");
    assert.equal(getRedRocksDccMasterScheduleEventsForYear(2027), null);

    const events2027 = await getEventsCatalog(2027, "redrocks");
    assert.equal(events2027.length, 75);
  } finally {
    if (prev === undefined) {
      delete process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE;
    } else {
      process.env.PARR_DCC_MASTER_EVENT_SCHEDULE_MODE = prev;
    }
  }
});

test("rescheduled events move to their updated currentDateKey and cancelled events are excluded from selectable upcoming events", async () => {
  const valid = loadCommittedDccSnapshot();
  const cloned: DccMasterEventScheduleSnapshot = {
    ...valid,
    contractVersion: DCC_MASTER_EVENT_SCHEDULE_CONTRACT,
    events: valid.events.map((ev, idx) => {
      if (idx === 60) {
        return {
          ...ev,
          lifecycleStatus: "rescheduled",
          currentDateKey: "2027-10-29",
          startLocal: "2027-10-29T19:00:00",
        };
      }
      if (idx === 61) {
        return {
          ...ev,
          lifecycleStatus: "cancelled",
        };
      }
      return ev;
    }),
  };

  try {
    setDccMasterEventScheduleSnapshotOverrideForTests(cloned);
    const rescheduledId = cloned.events[60].eventId;
    const cancelledId = cloned.events[61].eventId;

    const upcoming = await getUpcomingEventsCatalog({
      scopes: ["redrocks"],
      venueId: "red-rocks-amphitheatre",
      fromDateKey: "2027-01-01",
      years: [2027],
    });

    const foundRescheduled = upcoming.find((e) => e.dccEventId === rescheduledId);
    assert.ok(foundRescheduled, "Rescheduled show must appear in upcoming catalog");
    assert.equal(foundRescheduled.dateKey, "2027-10-29");
    assert.equal(foundRescheduled.lifecycleStatus, "rescheduled");

    const foundCancelled = upcoming.find((e) => e.dccEventId === cancelledId);
    assert.equal(foundCancelled, undefined, "Cancelled show must not be selectable in upcoming booking catalog");
  } finally {
    setDccMasterEventScheduleSnapshotOverrideForTests(undefined);
  }
});
