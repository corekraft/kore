import { expect, test } from "vitest";
import { DAILY_RETENTION, prunableBackups } from "./backup-retention.js";

const PREFIX = "vps/golden-path/pg-main/app";
const PLATFORM = "vps/kore-system/pg-platform/keycloak";

function backupOn(day: number, prefix = PREFIX): string {
  const dd = String(day).padStart(2, "0");
  return `${prefix}/2026-11-${dd}T02-00-00Z.sql.age`;
}

function sixteenDays(prefix = PREFIX): string[] {
  return Array.from({ length: 16 }, (_, index) => backupOn(index + 1, prefix));
}

test("the retention keeps the newest 14 daily backups per database", () => {
  expect(DAILY_RETENTION).toBe(14);
  expect(prunableBackups(sixteenDays())).toEqual([backupOn(1), backupOn(2)]);
});

test("a database with 14 or fewer backups selects nothing", () => {
  const fourteen = sixteenDays().slice(2);
  expect(prunableBackups(fourteen)).toEqual([]);
});

test("it selects by timestamp, never by the order the listing returns them", () => {
  const shuffled = [...sixteenDays()].reverse();
  expect(prunableBackups(shuffled)).toEqual([backupOn(1), backupOn(2)]);
});

test("a stage ledger copy is never selected, however many the prefix holds, because the copies are append-only", () => {
  const ledgers = Array.from(
    { length: 20 },
    (_, index) =>
      `vps/stage-ledger/2026-11-${String(index + 1).padStart(2, "0")}T02-00-00Z.jsonl.age`,
  );
  const manifests = ledgers.map((key) => `${key}.manifest.json`);
  expect(prunableBackups([...ledgers, ...manifests])).toEqual([]);
});

test("retention counts each database on its own, so one database never prunes another", () => {
  const platform = Array.from({ length: 15 }, (_, index) =>
    backupOn(index + 1, PLATFORM),
  );
  expect(prunableBackups([...sixteenDays(), ...platform])).toEqual([
    backupOn(1),
    backupOn(2),
    backupOn(1, PLATFORM),
  ]);
});

test("nothing newer than the kept backups is ever selected", () => {
  const selected = prunableBackups(sixteenDays());
  for (const key of selected) {
    expect(key < backupOn(3)).toBe(true);
  }
  expect(selected).not.toContain(backupOn(16));
});

test("a key that does not carry the backup layout is never selected and does not count toward the 14", () => {
  const stray = [
    `${PREFIX}/notes.txt`,
    `${PREFIX}/2026-11-01T02-00-00Z.sql.age.manifest.json`,
    `${PREFIX}/latest`,
  ];
  expect(prunableBackups([...sixteenDays().slice(2), ...stray])).toEqual([]);
});

test("a backup in a folder for its day counts toward its database, not toward its day", () => {
  const partition =
    "corekraft/platform/svc/flagger/environment=nonprod/database=flag-service-db";
  const keys = Array.from({ length: 16 }, (_, index) => {
    const day = `2026-11-${String(index + 1).padStart(2, "0")}`;
    return `${partition}/date=${day}/${day}T02-00-00Z.sql.age`;
  });
  expect(prunableBackups(keys)).toEqual(keys.slice(0, 2));
});

const SNAPSHOT_PREFIX = "vps/openbao/openbao/raft";

function snapshotOn(day: number): string {
  const dd = String(day).padStart(2, "0");
  return `${SNAPSHOT_PREFIX}/2026-11-${dd}T02-00-00Z.snap.age`;
}

test("the prune keeps the 14 newest snapshots and removes the older ones", () => {
  const snapshots = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(prunableBackups(snapshots)).toEqual([snapshotOn(1), snapshotOn(2)]);
});

test("the retention keeps the newest 14 OpenBao snapshots, and counts them apart from the databases", () => {
  const snapshots = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(prunableBackups([...sixteenDays(), ...snapshots])).toEqual([
    backupOn(1),
    backupOn(2),
    snapshotOn(1),
    snapshotOn(2),
  ]);
});
