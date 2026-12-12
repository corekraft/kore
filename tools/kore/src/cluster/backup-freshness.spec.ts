import { expect, test, vi } from "vitest";
import type { BackupManifest } from "./backup-manifest.js";
import { freshnessRecordOf } from "./backup-freshness.js";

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

test("the upload pair describes the bytes the job sent, so a short upload shows its own size and digest", () => {
  expect(freshnessRecordOf(MANIFEST, Buffer.from("ABC"))).toMatchObject({
    manifestDigest: "digest-of-the-ciphertext",
    sizeBytes: 6,
    uploadDigest: "sha256:ABC",
    uploadSizeBytes: 3,
  });
});
