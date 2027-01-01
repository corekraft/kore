import { expect, test, vi } from "vitest";
import { retentionPlan } from "./backup-retention.js";
import {
  manifestTextFor,
  otherKeySignature,
  readerOf,
  signatureText,
  signSet,
  testCheck,
  writeSet,
} from "./backup-retention.fixtures.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

const PREFIX = "vps/golden-path/pg-main/app";
const PLATFORM = "vps/kore-system/pg-platform/keycloak";
const PROD_COPIES = 14;

function backupOn(day: number, prefix = PREFIX): string {
  const dd = String(day).padStart(2, "0");
  return `${prefix}/2026-11-${dd}T02-00-00Z.sql.age`;
}

function complete(dumps: readonly string[]): string[] {
  return dumps.flatMap((dump) => signSet(dump));
}

function sixteenDays(prefix = PREFIX): string[] {
  return Array.from({ length: 16 }, (_, index) => backupOn(index + 1, prefix));
}

function planFor(
  entries: Map<string, string>,
  keys: readonly string[],
  keep: number,
  environment = "vps",
) {
  return retentionPlan(
    keys,
    keep,
    testCheck(environment, { read: readerOf(entries) }),
  );
}

test("a set whose signature does not verify never counts toward the kept copies and never pushes a genuine set out", async () => {
  const entries = new Map<string, string>();
  const genuine = writeSet(entries, backupOn(1));
  const changed = [backupOn(5), backupOn(6), backupOn(7)];
  const newer = changed.flatMap((dump) => {
    const manifest = manifestTextFor(dump);
    return writeSet(entries, dump, manifest, otherKeySignature(manifest));
  });
  const plan = await planFor(entries, [...genuine, ...newer], 1);
  expect(plan.selected).toEqual([]);
  expect(plan.unverified.map((item) => item.key)).toEqual(changed);
});

test("with no public key listed, prune deletes nothing", async () => {
  const check = { ...testCheck(), signingKeys: {} };
  await expect(
    retentionPlan(complete(sixteenDays()), 14, check),
  ).rejects.toThrow("no public key is listed for vps");
});

test("a group with fewer verified sets than it keeps fails with the group name and deletes nothing", async () => {
  const entries = new Map<string, string>();
  const genuine = writeSet(entries, backupOn(1));
  const manifest = manifestTextFor(backupOn(5));
  const changed = writeSet(
    entries,
    backupOn(5),
    manifest,
    otherKeySignature(manifest),
  );
  await expect(planFor(entries, [...genuine, ...changed], 2)).rejects.toThrow(
    `only 1 of 2 required sets verify under ${PREFIX}`,
  );
});

test("a read error while verifying refuses the run so nothing is selected", async () => {
  const read = async (): Promise<string> => {
    throw new Error("HTTP 500");
  };
  await expect(
    retentionPlan(
      complete(sixteenDays()),
      PROD_COPIES,
      testCheck("vps", { read }),
    ),
  ).rejects.toThrow(/backup prune could not read .*nothing was deleted/);
});

test("a real good bucket of 16 signed days keeps the newest 14 and prunes the oldest 2", async () => {
  const plan = await retentionPlan(
    complete(sixteenDays()),
    PROD_COPIES,
    testCheck(),
  );
  expect(plan.selected).toEqual([backupOn(1), backupOn(2)]);
  expect(plan.unverified).toEqual([]);
});

test("a genuine manifest and signature copied under a newer date do not verify", async () => {
  const entries = new Map<string, string>();
  const original = backupOn(1);
  const newer = backupOn(5);
  const genuine = writeSet(entries, original);
  const manifest = manifestTextFor(original);
  const copied = writeSet(entries, newer, manifest, signatureText(manifest));
  const plan = await planFor(entries, [...genuine, ...copied], 1);
  expect(plan.selected).toEqual([]);
  expect(plan.unverified).toEqual([
    {
      key: newer,
      reason: `the manifest at ${newer}${MANIFEST_SUFFIX} does not describe ${newer}; nothing was decrypted. Pass the object key of a backup whose manifest matches it: the backup job writes each manifest beside its object under the same name`,
    },
  ]);
});

test("a genuine manifest and signature copied under another database do not verify", async () => {
  const other = "vps/golden-path/pg-main/other";
  const entries = new Map<string, string>();
  const original = backupOn(1);
  const copy = backupOn(1, other);
  const genuine = writeSet(entries, original);
  const manifest = manifestTextFor(original);
  const copied = writeSet(entries, copy, manifest, signatureText(manifest));
  const otherGenuine = writeSet(entries, backupOn(2, other));
  const plan = await planFor(
    entries,
    [...genuine, ...copied, ...otherGenuine],
    1,
  );
  expect(plan.selected).toEqual([]);
  expect(plan.unverified).toEqual([
    {
      key: copy,
      reason: `the manifest at ${copy}${MANIFEST_SUFFIX} does not describe ${copy}; nothing was decrypted. Pass the object key of a backup whose manifest matches it: the backup job writes each manifest beside its object under the same name`,
    },
  ]);
});

test("a changed manifest does not verify", async () => {
  const entries = new Map<string, string>();
  const changedKey = backupOn(1);
  const manifest = manifestTextFor(changedKey);
  const signature = signatureText(manifest);
  const changed = writeSet(
    entries,
    changedKey,
    manifest.replace("age1test", "age1changed"),
    signature,
  );
  const genuine = writeSet(entries, backupOn(2));
  const plan = await planFor(entries, [...changed, ...genuine], 1);
  expect(plan.selected).toEqual([]);
  expect(plan.unverified).toEqual([
    {
      key: changedKey,
      reason: `the manifest ${changedKey}${MANIFEST_SUFFIX} changed after it was signed: its bytes do not have the SHA-256 that ${changedKey}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX} names; nothing was decrypted. Pick another backup, because a manifest that changed must not be restored`,
    },
  ]);
});

test("a short dump group where every set verifies keeps its reason and other groups go on", async () => {
  const entries = new Map<string, string>();
  const short = writeSet(entries, backupOn(1));
  const full = [1, 2, 3].flatMap((day) =>
    writeSet(entries, backupOn(day, PLATFORM)),
  );
  const plan = await planFor(entries, [...short, ...full], 2);
  expect(plan.selected).toEqual([backupOn(1, PLATFORM)]);
  expect(plan.unverified).toEqual([]);
  expect(plan.reason).toBe(
    `only 1 of 2 full sets exist under ${PREFIX}: nothing in that group was selected; a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature, then rerun kore backup prune`,
  );
});

test("a short group with an unverified set selects nothing there and names its group and set in the error", async () => {
  const entries = new Map<string, string>();
  const short = [
    ...writeSet(entries, backupOn(1)),
    ...writeSet(
      entries,
      backupOn(5),
      manifestTextFor(backupOn(5)),
      otherKeySignature(manifestTextFor(backupOn(5))),
    ),
  ];
  const full = [1, 2, 3].flatMap((day) =>
    writeSet(entries, backupOn(day, PLATFORM)),
  );
  const failure = await planFor(entries, [...short, ...full], 2).catch(
    (error: unknown) => error,
  );
  expect((failure as Error).message).toContain(
    `only 1 of 2 required sets verify under ${PREFIX}`,
  );
  expect((failure as Error).message).toContain(
    `unverified sets: ${backupOn(5)}`,
  );
  expect((failure as { selected?: string[] }).selected).toEqual([
    backupOn(1, PLATFORM),
  ]);
});

test("a failing group's error names the unverified set of the second group", async () => {
  const entries = new Map<string, string>();
  const short = [
    ...writeSet(entries, backupOn(1)),
    ...writeSet(
      entries,
      backupOn(5),
      manifestTextFor(backupOn(5)),
      otherKeySignature(manifestTextFor(backupOn(5))),
    ),
  ];
  const other = "vps/golden-path/pg-main/other";
  const otherFull = [1, 2, 3].flatMap((day) =>
    writeSet(entries, backupOn(day, other)),
  );
  const otherUnverified = backupOn(4, other);
  const otherChanged = writeSet(
    entries,
    otherUnverified,
    manifestTextFor(otherUnverified),
    otherKeySignature(manifestTextFor(otherUnverified)),
  );
  const failure = await planFor(
    entries,
    [...short, ...otherFull, ...otherChanged],
    2,
  ).catch((error: unknown) => error);
  expect((failure as Error).message).toContain(otherUnverified);
});

test("a genuine set copied into another date folder under the same name does not count twice", async () => {
  const partition =
    "corekraft/platform/svc/flagger/environment=nonprod/database=flag-service-db";
  const original = `${partition}/date=2026-11-01/2026-11-01T02-00-00Z.sql.age`;
  const copy = `${partition}/date=2026-11-02/2026-11-01T02-00-00Z.sql.age`;
  const newer = `${partition}/date=2026-11-02/2026-11-02T02-00-00Z.sql.age`;
  const entries = new Map<string, string>();
  const originalSet = writeSet(entries, original);
  const manifest = manifestTextFor(original);
  const copySet = writeSet(entries, copy, manifest, signatureText(manifest));
  const newerSet = writeSet(entries, newer);
  const plan = await planFor(
    entries,
    [...originalSet, ...copySet, ...newerSet],
    2,
    "nonprod",
  );
  expect(plan.selected).toEqual([]);
  expect(plan.unverified.map((item) => item.key)).toEqual([copy]);
});

function snapshotOn(day: number): string {
  const dd = String(day).padStart(2, "0");
  return `vps/openbao/openbao/raft/2026-11-${dd}T02-00-00Z.snap.age`;
}

function snapshotKeys(): string[] {
  return Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  ).flatMap((object) => [object, `${object}${MANIFEST_SUFFIX}`]);
}

test("a snapshot-only group selects, counts and deletes by manifest presence as on the base commit", async () => {
  const read = vi.fn(async () => "unexpected");
  const plan = await retentionPlan(
    snapshotKeys(),
    14,
    testCheck("vps", { read }),
  );
  expect(plan.selected).toEqual([snapshotOn(1), snapshotOn(2)]);
  expect(plan.unverified).toEqual([]);
  expect(plan.reason).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});

test("a snapshot-only bucket with an empty key list works as on the base commit", async () => {
  const read = vi.fn(async () => "unexpected");
  const plan = await retentionPlan(snapshotKeys(), 14, {
    environment: "vps",
    signingKeys: {},
    read,
  });
  expect(plan.selected).toEqual([snapshotOn(1), snapshotOn(2)]);
  expect(plan.unverified).toEqual([]);
  expect(plan.reason).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});
