import { expect, test } from "vitest";
import {
  prunableBackups,
  retentionPlan,
  retentionReason,
} from "./backup-retention.js";
import { signSet, testCheck } from "./backup-retention.fixtures.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

const PREFIX = "vps/golden-path/pg-main/app";
const PLATFORM = "vps/kore-system/pg-platform/keycloak";
const PROD_COPIES = 14;
const NONPROD_COPIES = 3;

function backupOn(day: number, prefix = PREFIX): string {
  const dd = String(day).padStart(2, "0");
  return `${prefix}/2026-11-${dd}T02-00-00Z.sql.age`;
}

function fullSet(dump: string): string[] {
  return signSet(dump);
}

async function selection(
  keys: readonly string[],
  keep: number,
  check = testCheck(),
): Promise<string[]> {
  return (await retentionPlan(keys, keep, check)).selected;
}

async function reasonOf(
  keys: readonly string[],
  keep: number,
): Promise<string | undefined> {
  return (await retentionPlan(keys, keep, testCheck())).reason;
}

function complete(dumps: readonly string[]): string[] {
  return dumps.flatMap((dump) => fullSet(dump));
}

function sixteenDays(prefix = PREFIX): string[] {
  return Array.from({ length: 16 }, (_, index) => backupOn(index + 1, prefix));
}

test("the retention keeps the newest copies the caller names, per database", async () => {
  expect(await selection(complete(sixteenDays()), PROD_COPIES)).toEqual([
    backupOn(1),
    backupOn(2),
  ]);
});

test("the nonprod count of 3 keeps the newest 3 daily backups and selects the 13 older ones", async () => {
  expect(await selection(complete(sixteenDays()), NONPROD_COPIES)).toEqual(
    Array.from({ length: 13 }, (_, index) => backupOn(index + 1)),
  );
});

test("a database with as many backups as it keeps selects nothing", async () => {
  const kept = complete(sixteenDays().slice(2));
  expect(await selection(kept, PROD_COPIES)).toEqual([]);
});

test("it selects by timestamp, never by the order the listing returns them", async () => {
  const shuffled = complete([...sixteenDays()].reverse());
  expect(await selection(shuffled, PROD_COPIES)).toEqual([
    backupOn(1),
    backupOn(2),
  ]);
});

test("a stage ledger copy is never selected, however many the prefix holds", () => {
  const ledgers = Array.from(
    { length: 20 },
    (_, index) =>
      `vps/stage-ledger/2026-11-${String(index + 1).padStart(2, "0")}T02-00-00Z.jsonl.age`,
  );
  const manifests = ledgers.map((key) => `${key}.manifest.json`);
  expect(prunableBackups([...ledgers, ...manifests], PROD_COPIES)).toEqual([]);
});

test("retention counts each database on its own, so one database never prunes another", async () => {
  const platform = Array.from({ length: 15 }, (_, index) =>
    backupOn(index + 1, PLATFORM),
  );
  expect(
    await selection(complete([...sixteenDays(), ...platform]), PROD_COPIES),
  ).toEqual([backupOn(1), backupOn(2), backupOn(1, PLATFORM)]);
});

test("nothing newer than the kept backups is ever selected", async () => {
  const selected = await selection(complete(sixteenDays()), PROD_COPIES);
  for (const key of selected) {
    expect(key < backupOn(3)).toBe(true);
  }
  expect(selected).not.toContain(backupOn(16));
});

test("a key that does not carry the backup layout is never selected and does not count toward the kept copies", async () => {
  const stray = [
    `${PREFIX}/notes.txt`,
    `${PREFIX}/2026-11-01T02-00-00Z.sql.age.manifest.json`,
    `${PREFIX}/2026-11-01T02-00-00Z.sql.age.manifest.json${SIGNATURE_SUFFIX}`,
    `${PREFIX}/latest`,
  ];
  const sixFullSets = complete(sixteenDays().slice(10));
  const keys = [...sixFullSets, ...stray];
  expect(await selection(keys, 7)).toEqual([]);
  expect(await reasonOf(keys, 7)).toBe(
    `only 6 of 7 full sets exist under ${PREFIX}: nothing in that group was selected; a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature, then rerun kore backup prune`,
  );
});

test("a backup in a folder for its day counts toward its database, not toward its day", async () => {
  const partition =
    "corekraft/platform/svc/flagger/environment=nonprod/database=flag-service-db";
  const keys = Array.from({ length: 16 }, (_, index) => {
    const day = `2026-11-${String(index + 1).padStart(2, "0")}`;
    return `${partition}/date=${day}/${day}T02-00-00Z.sql.age`;
  });
  expect(
    await selection(complete(keys), PROD_COPIES, testCheck("nonprod")),
  ).toEqual(keys.slice(0, 2));
});

test("three unsigned dumps newer than three good sets keep the three good sets", async () => {
  const good = complete([backupOn(1), backupOn(2), backupOn(3)]);
  const unsigned = [backupOn(4), backupOn(5), backupOn(6)];
  expect(await selection([...good, ...unsigned], NONPROD_COPIES)).toEqual([]);
});

test("a dump missing its manifest or its signature never counts as kept", async () => {
  const missingSignature = [backupOn(3), `${backupOn(3)}${MANIFEST_SUFFIX}`];
  const missingManifest = [
    backupOn(4),
    `${backupOn(4)}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
  ];
  const keys = [
    ...complete([backupOn(1), backupOn(2)]),
    ...missingSignature,
    ...missingManifest,
  ];
  expect(await selection(keys, 1)).toEqual([backupOn(1)]);
  expect(await reasonOf(keys, 1)).toBeUndefined();
});

test("an incomplete dump older than the oldest kept full set is selected, and a newer one stays", async () => {
  const older = backupOn(4);
  const newer = backupOn(7);
  const keys = [...complete([backupOn(5), backupOn(6)]), older, newer];
  expect(await selection(keys, 2)).toEqual([older]);
});

test("a group with one full set and ten incomplete sets older than it selects nothing when keep is 7", async () => {
  const incomplete = Array.from({ length: 10 }, (_, index) =>
    backupOn(index + 1),
  );
  const keys = [...complete([backupOn(11)]), ...incomplete];
  expect(await selection(keys, 7)).toEqual([]);
});

test("a group with six full sets selects nothing when keep is 7, even with incomplete sets older than them", async () => {
  const full = Array.from({ length: 6 }, (_, index) => backupOn(index + 10));
  const incomplete = Array.from({ length: 4 }, (_, index) =>
    backupOn(index + 1),
  );
  expect(await selection([...complete(full), ...incomplete], 7)).toEqual([]);
});

test("a group with seven full sets selects the three incomplete sets older than the oldest kept set", async () => {
  const full = Array.from({ length: 7 }, (_, index) => backupOn(index + 11));
  const incomplete = Array.from({ length: 3 }, (_, index) =>
    backupOn(index + 1),
  );
  expect(await selection([...complete(full), ...incomplete], 7)).toEqual(
    incomplete,
  );
});

test("an incomplete set newer than the oldest kept full set stays", async () => {
  const full = Array.from({ length: 7 }, (_, index) => backupOn(index * 2 + 2));
  expect(await selection([...complete(full), backupOn(5)], 7)).toEqual([]);
});

test("the reason gives the count of full sets when a group has fewer than keep", async () => {
  const incomplete = Array.from({ length: 10 }, (_, index) =>
    backupOn(index + 1),
  );
  const keys = [...complete([backupOn(11)]), ...incomplete];
  expect(await reasonOf(keys, 7)).toBe(
    `only 1 of 7 full sets exist under ${PREFIX}: nothing in that group was selected; a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature, then rerun kore backup prune`,
  );
});

test("with no full set in a group, retention selects nothing and gives the reason", async () => {
  const unsigned = Array.from({ length: 16 }, (_, index) =>
    backupOn(index + 1),
  );
  expect(await selection(unsigned, NONPROD_COPIES)).toEqual([]);
  expect(await reasonOf(unsigned, NONPROD_COPIES)).toBe(
    `no full set of dump, manifest and signature exists under ${PREFIX}: nothing in that group was selected; a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature, then rerun kore backup prune`,
  );
});

const SNAPSHOT_PREFIX = "vps/openbao/openbao/raft";

function snapshotOn(day: number): string {
  const dd = String(day).padStart(2, "0");
  return `${SNAPSHOT_PREFIX}/2026-11-${dd}T02-00-00Z.snap.age`;
}

function snapshotSet(object: string): string[] {
  return [object, `${object}${MANIFEST_SUFFIX}`];
}

function completeSnapshots(objects: readonly string[]): string[] {
  return objects.flatMap((object) => snapshotSet(object));
}

test("the prune keeps the 14 newest snapshots and removes the older ones", () => {
  const snapshots = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(prunableBackups(completeSnapshots(snapshots), PROD_COPIES)).toEqual([
    snapshotOn(1),
    snapshotOn(2),
  ]);
});

test("the nonprod count of 3 keeps the newest 3 OpenBao snapshots and selects the 13 older ones", () => {
  const snapshots = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(prunableBackups(completeSnapshots(snapshots), NONPROD_COPIES)).toEqual(
    Array.from({ length: 13 }, (_, index) => snapshotOn(index + 1)),
  );
});

test("the retention keeps the newest 14 OpenBao snapshots, and counts them apart from the databases", async () => {
  const snapshots = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(
    await selection(
      [...complete(sixteenDays()), ...completeSnapshots(snapshots)],
      PROD_COPIES,
    ),
  ).toEqual([backupOn(1), backupOn(2), snapshotOn(1), snapshotOn(2)]);
});

test("a snapshot with no manifest does not count toward the kept copies, and its reason names the manifest", () => {
  const withManifest = completeSnapshots([
    snapshotOn(1),
    snapshotOn(2),
    snapshotOn(3),
  ]);
  const bareObject = [snapshotOn(4)];
  expect(prunableBackups([...withManifest, ...bareObject], 2)).toEqual([
    snapshotOn(1),
  ]);
  expect(retentionReason(bareObject, 2)).toBe(
    `no full set of snapshot and manifest exists under ${SNAPSHOT_PREFIX}: nothing in that group was selected; a snapshot counts only as a full set, so check that the snapshot job uploads its manifest beside the snapshot, then rerun kore backup prune`,
  );
});

test("a snapshot group with one full set and ten incomplete snapshots older than it selects nothing when keep is 7", () => {
  const incomplete = Array.from({ length: 10 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(
    prunableBackups([...completeSnapshots([snapshotOn(11)]), ...incomplete], 7),
  ).toEqual([]);
});

test("a snapshot group with seven full sets selects the three incomplete snapshots older than the oldest kept one", () => {
  const full = Array.from({ length: 7 }, (_, index) => snapshotOn(index + 11));
  const incomplete = Array.from({ length: 3 }, (_, index) =>
    snapshotOn(index + 1),
  );
  expect(
    prunableBackups([...completeSnapshots(full), ...incomplete], 7),
  ).toEqual(incomplete);
});
