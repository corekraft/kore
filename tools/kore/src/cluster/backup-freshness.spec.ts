import { expect, test, vi } from "vitest";
import type { DrillEvidenceRecord } from "./backup-evidence.js";
import type { BackupManifest } from "./backup-manifest.js";
import { drillStatusOf, freshnessRecordOf } from "./backup-freshness.js";

vi.mock("./export-manifest.js", () => ({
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

test("a database with no weekly drill inside the window reads as missed", () => {
  expect(drillStatusOf([], "pg-main", NOW)).toBe("missed");
});

test("a weekly drill older than the window reads as missed", () => {
  const stale = drill({
    result: "passed",
    time: new Date(NOW.getTime() - 30 * DAY).toISOString(),
  });

  expect(drillStatusOf([stale], "pg-main", NOW)).toBe("missed");
});

test("controller drills and other databases' drills do not count toward a database's weekly status", () => {
  const evidence = [
    drill({ result: "passed", source: "controller" }),
    drill({ result: "passed", database: "keycloak-db" }),
  ];

  expect(drillStatusOf(evidence, "pg-main", NOW)).toBe("missed");
});

test("a freshness record given drill evidence carries the drill status at the backup's creation time", () => {
  expect(
    freshnessRecordOf(MANIFEST, Buffer.from("ABCDEF"), [
      drill({ result: "failed" }),
    ]),
  ).toMatchObject({ database: "pg-main", drillStatus: "failed" });
});

test("the upload pair describes the bytes the job sent, so a short upload shows its own size and digest", () => {
  expect(freshnessRecordOf(MANIFEST, Buffer.from("ABC"))).toMatchObject({
    manifestDigest: "digest-of-the-ciphertext",
    sizeBytes: 6,
    uploadDigest: "sha256:ABC",
    uploadSizeBytes: 3,
  });
});
