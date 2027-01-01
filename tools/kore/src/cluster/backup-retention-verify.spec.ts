import { expect, test, vi } from "vitest";
import { parseBackupObject } from "./backup-layout.js";
import { parseBackupManifest } from "./backup-manifest.js";
import { retentionPlan, type RetentionCheck } from "./backup-retention.js";
import { verifySignedManifest } from "./backup-signature.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";
import { assertManifestDescribes } from "./restore-target-checks.js";

vi.mock("./backup-layout.js", () => ({
  parseBackupObject: vi.fn(),
  parseOpenBaoSnapshotObject: vi.fn(),
}));
vi.mock("./backup-manifest.js", () => ({ parseBackupManifest: vi.fn() }));
vi.mock("./backup-openbao-manifest.js", () => ({
  parseOpenBaoSnapshotManifest: vi.fn(),
}));
vi.mock("./backup-signature.js", () => ({ verifySignedManifest: vi.fn() }));
vi.mock("./restore-target-checks.js", () => ({
  assertManifestDescribes: vi.fn(),
}));

const PREFIX = "vps/golden-path/pg-main/app";
const PROD_COPIES = 14;

function backupOn(day: number, prefix = PREFIX): string {
  const dd = String(day).padStart(2, "0");
  return `${prefix}/2026-11-${dd}T02-00-00Z.sql.age`;
}

function complete(dumps: readonly string[]): string[] {
  return dumps.flatMap((dump) => [
    dump,
    `${dump}${MANIFEST_SUFFIX}`,
    `${dump}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
  ]);
}

function sixteenDays(prefix = PREFIX): string[] {
  return Array.from({ length: 16 }, (_, index) => backupOn(index + 1, prefix));
}

const SIGNING_KEYS = {
  vps: [{ name: "backup-vps", version: 1, publicKey: "public-key" }],
};

function reading(
  changed: readonly string[] = [],
): (key: string) => Promise<string> {
  return async (key: string) => {
    if (!key.endsWith(MANIFEST_SUFFIX)) {
      return "signature";
    }
    const dump = key.slice(0, -MANIFEST_SUFFIX.length);
    return changed.includes(dump) ? "changed" : "manifest";
  };
}

function checkFor(read = reading()): RetentionCheck {
  vi.mocked(parseBackupObject).mockImplementation((key) => ({ key }) as never);
  vi.mocked(parseBackupManifest).mockImplementation(
    (bytes) => ({ bytes }) as never,
  );
  vi.mocked(assertManifestDescribes).mockImplementation(() => undefined);
  vi.mocked(verifySignedManifest).mockImplementation((signed) => {
    if (signed.bytes === "changed") {
      throw new Error("the signature does not verify");
    }
  });
  return { environment: "vps", signingKeys: SIGNING_KEYS, read };
}

test("a set whose signature does not verify never counts toward the kept copies and never pushes a genuine set out", async () => {
  const changed = [backupOn(5), backupOn(6), backupOn(7)];
  const keys = [...complete([backupOn(1)]), ...complete(changed)];
  const plan = await retentionPlan(keys, 1, checkFor(reading(changed)));
  expect(plan.selected).toEqual([]);
  expect(plan.unverified.map((item) => item.key)).toEqual(changed);
});

test("with no public key listed, prune deletes nothing", async () => {
  const check = { ...checkFor(), signingKeys: {} };
  await expect(
    retentionPlan(complete(sixteenDays()), 14, check),
  ).rejects.toThrow("no public key is listed for vps");
});

test("a group with fewer verified sets than it keeps fails with the group name and deletes nothing", async () => {
  const changed = [backupOn(5)];
  const keys = [...complete([backupOn(1)]), ...complete(changed)];
  await expect(
    retentionPlan(keys, 2, checkFor(reading(changed))),
  ).rejects.toThrow(`only 1 of 2 required sets verify under ${PREFIX}`);
});

test("a read error while verifying refuses the run so nothing is selected", async () => {
  const read = async (): Promise<string> => {
    throw new Error("HTTP 500");
  };
  await expect(
    retentionPlan(complete(sixteenDays()), 14, checkFor(read)),
  ).rejects.toThrow(/backup prune could not read .*nothing was deleted/);
});

test("verified sets past the kept count are pruned as before", async () => {
  const plan = await retentionPlan(
    complete(sixteenDays()),
    PROD_COPIES,
    checkFor(),
  );
  expect(plan.selected).toEqual([backupOn(1), backupOn(2)]);
  expect(plan.unverified).toEqual([]);
});

function snapshotOn(day: number): string {
  const dd = String(day).padStart(2, "0");
  return `vps/openbao/openbao/raft/2026-11-${dd}T02-00-00Z.snap.age`;
}

test("a snapshot-only group selects, counts and deletes by manifest presence as on the base commit", async () => {
  const keys = Array.from({ length: 16 }, (_, index) =>
    snapshotOn(index + 1),
  ).flatMap((object) => [object, `${object}${MANIFEST_SUFFIX}`]);
  const read = vi.fn(async () => "unexpected");
  const plan = await retentionPlan(keys, 14, checkFor(read));
  expect(plan.selected).toEqual([snapshotOn(1), snapshotOn(2)]);
  expect(plan.unverified).toEqual([]);
  expect(plan.reason).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});
