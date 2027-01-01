import { expect, test, vi } from "vitest";
import type { DrillEvidenceRecord } from "./backup-evidence.js";
import type { BackupManifest } from "./backup-manifest.js";
import type { OpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";
import { SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  drillEvidenceOf,
  drillStatusOf,
  freshnessRecordOf,
  ledgerCopyWarning,
  ledgerListPrefix,
  newestListedLedgerCopy,
  openbaoSnapshotRecordOf,
} from "./backup-freshness.js";

vi.mock("./export-manifest.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./export-manifest.js")>()),
  sha256: vi.fn((contents: string | Buffer) => `sha256:${String(contents)}`),
}));

const MANIFEST: BackupManifest = {
  version: 1,
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  recipient: "age1vps",
  contents: {
    kind: "cnpg-database",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
    format: "pg_dump-plain",
  },
  artifact: {
    file: "2026-11-23T04-05-06Z.sql.age",
    sha256: "digest-of-the-ciphertext",
    bytes: 6,
  },
  target: { kind: "off-host" },
  recipients: ["age1vps"],
  dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
};

test("a freshness record names the backed-up database by its cluster and takes its manifest pair and its creation time", () => {
  expect(freshnessRecordOf(MANIFEST, Buffer.from("ABCDEF"))).toEqual({
    database: "pg-main",
    manifestDigest: "digest-of-the-ciphertext",
    sizeBytes: 6,
    time: "2026-11-23T04:05:06.000Z",
    uploadDigest: "sha256:ABCDEF",
    uploadSizeBytes: 6,
  });
});

const NOW = new Date("2026-11-23T04:05:06.000Z");
const DAY = 24 * 60 * 60 * 1000;

function drill(
  overrides: Partial<DrillEvidenceRecord> & Pick<DrillEvidenceRecord, "result">,
): DrillEvidenceRecord {
  return {
    source: "weekly-canary",
    time: new Date(NOW.getTime() - DAY).toISOString(),
    database: "pg-main",
    ...overrides,
  };
}

test("a database whose latest weekly drill passed reads as passed", () => {
  expect(drillStatusOf([drill({ result: "passed" })], "pg-main", NOW)).toBe(
    "passed",
  );
});

test("a database whose latest weekly drill failed reads as failed, even after an earlier pass", () => {
  const evidence = [
    drill({
      result: "passed",
      time: new Date(NOW.getTime() - 9 * DAY).toISOString(),
    }),
    drill({
      result: "failed",
      time: new Date(NOW.getTime() - 2 * DAY).toISOString(),
    }),
  ];

  expect(drillStatusOf(evidence, "pg-main", NOW)).toBe("failed");
});

test("a database with no weekly drill line reads as none", () => {
  expect(drillStatusOf([], "pg-main", NOW)).toBe("none");
});

test("a latest weekly drill that passed longer ago than the window reads as missed", () => {
  const stale = drill({
    result: "passed",
    time: new Date(NOW.getTime() - 30 * DAY).toISOString(),
  });

  expect(drillStatusOf([stale], "pg-main", NOW)).toBe("missed");
});

test("a latest weekly drill that failed reads as failed even when it is older than the window", () => {
  const stale = drill({
    result: "failed",
    time: new Date(NOW.getTime() - 30 * DAY).toISOString(),
  });

  expect(drillStatusOf([stale], "pg-main", NOW)).toBe("failed");
});

test("controller drills and other databases' drills do not count toward a database's weekly status", () => {
  const evidence = [
    drill({ result: "passed", source: "controller" }),
    drill({ result: "passed", database: "keycloak-db" }),
  ];

  expect(drillStatusOf(evidence, "pg-main", NOW)).toBe("none");
});

test("a freshness record given drill evidence carries the drill status at the backup's creation time", () => {
  expect(
    freshnessRecordOf(MANIFEST, Buffer.from("ABCDEF"), [
      drill({ result: "failed" }),
    ]),
  ).toMatchObject({ database: "pg-main", drillStatus: "failed" });
});

test("a freshness record given drill evidence with no weekly line carries the drill status none", () => {
  expect(freshnessRecordOf(MANIFEST, Buffer.from("ABCDEF"), [])).toMatchObject({
    database: "pg-main",
    drillStatus: "none",
  });
});

test("the drill evidence is read only while the database-backups flag is on", async () => {
  const read = vi.fn(async () => [drill({ result: "passed" })]);
  const evidence = { read };

  expect(
    await drillEvidenceOf({
      environment: { features: { "database-backups": false } },
      evidence,
    }),
  ).toBeUndefined();
  expect(read).not.toHaveBeenCalled();

  expect(
    await drillEvidenceOf({
      environment: { features: { "database-backups": true } },
      evidence,
    }),
  ).toEqual([drill({ result: "passed" })]);
});

test("the upload pair describes the bytes the job sent, so a short upload shows its own size and digest", () => {
  expect(freshnessRecordOf(MANIFEST, Buffer.from("ABC"))).toMatchObject({
    manifestDigest: "digest-of-the-ciphertext",
    sizeBytes: 6,
    uploadDigest: "sha256:ABC",
    uploadSizeBytes: 3,
  });
});

const LEDGER_DAY = "vps/stage-ledger/2026-11-22T04-05-06Z.jsonl.age";
const LEDGER_DAY_MANIFEST = `${LEDGER_DAY}.manifest.json`;
const LEDGER_NEXT_DAY = "vps/stage-ledger/2026-11-23T04-05-06Z.jsonl.age";

test("the ledger listing reads only the environment's stage ledger folder", () => {
  expect(ledgerListPrefix("vps")).toBe("vps/stage-ledger/");
});

test("the newest listed ledger copy is the latest stamp whose object and manifest are both listed", () => {
  const keys = [LEDGER_DAY, LEDGER_DAY_MANIFEST, LEDGER_NEXT_DAY];

  expect(newestListedLedgerCopy("vps", keys)).toEqual(
    new Date("2026-11-22T04:05:06.000Z"),
  );
});

test("a ledger object with no manifest beside it is not a listed copy", () => {
  expect(newestListedLedgerCopy("vps", [LEDGER_DAY])).toBeUndefined();
});

test("a ledger signature file in the listing does not hide the newest ledger copy", () => {
  const keys = [
    LEDGER_DAY,
    LEDGER_DAY_MANIFEST,
    `${LEDGER_DAY_MANIFEST}${SIGNATURE_SUFFIX}`,
    LEDGER_NEXT_DAY,
  ];

  expect(newestListedLedgerCopy("vps", keys)).toEqual(
    new Date("2026-11-22T04:05:06.000Z"),
  );
});

test("a ledger copy of another environment does not count toward this one", () => {
  const keys = [
    "staging/stage-ledger/2026-11-23T04-05-06Z.jsonl.age",
    "staging/stage-ledger/2026-11-23T04-05-06Z.jsonl.age.manifest.json",
  ];

  expect(newestListedLedgerCopy("vps", keys)).toBeUndefined();
});

test("a database backup object does not count as a ledger copy", () => {
  const keys = [
    "vps/kore-backup/pg-main/app/2026-11-23T04-05-06Z.sql.age",
    "vps/kore-backup/pg-main/app/2026-11-23T04-05-06Z.sql.age.manifest.json",
  ];

  expect(newestListedLedgerCopy("vps", keys)).toBeUndefined();
});

test("with no ledger copy listed there is no newest listed copy to warn about", () => {
  expect(newestListedLedgerCopy("vps", [])).toBeUndefined();
  expect(ledgerCopyWarning(undefined, NOW)).toBeUndefined();
});

test("a newest listed copy exactly 48 hours old is not warned about", () => {
  const newest = new Date(NOW.getTime() - 2 * DAY);

  expect(ledgerCopyWarning(newest, NOW)).toBeUndefined();
});

test("a newest listed copy more than 48 hours old warns, naming its time, this run's time and the timer to check", () => {
  const newest = new Date(NOW.getTime() - 2 * DAY - 1000);

  expect(ledgerCopyWarning(newest, NOW)).toBe(
    "the newest listed stage ledger copy was made at 2026-11-21T04:05:05.000Z, more than 48 hours before this run at 2026-11-23T04:05:06.000Z; a daily copy has been missed, so check the run log of kore-ledger-copy.timer with journalctl -u kore-ledger-copy.service on kore-agents",
  );
});

test("the freshness record of an OpenBao snapshot names its cluster, takes the digest and size of the stored text, and carries no drill status", () => {
  const snapshot: OpenBaoSnapshotManifest = {
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: "age1vps,age1recovery",
    contents: {
      kind: "openbao-raft-snapshot",
      namespace: "openbao",
      cluster: "openbao",
      database: "raft",
      format: "raft-snapshot",
    },
    artifact: {
      file: "2026-11-23T04-05-06Z.snap.age",
      sha256: "digest-of-the-armored-text",
      bytes: 7,
    },
    target: { kind: "off-host" },
    recipients: ["age1vps", "age1recovery"],
    dump: { tool: "bao", version: "2.7.3" },
    sealKeyId: "kore-vps-static-seal-1",
  };
  expect(openbaoSnapshotRecordOf(snapshot, Buffer.from("ARMORED"))).toEqual({
    database: "openbao",
    manifestDigest: "digest-of-the-armored-text",
    sizeBytes: 7,
    time: "2026-11-23T04:05:06.000Z",
    uploadDigest: "sha256:ARMORED",
    uploadSizeBytes: 7,
  });
});
