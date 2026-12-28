import { beforeEach, expect, test, vi } from "vitest";
import { inClusterFreshnessStore } from "./backup-freshness-api.js";
import { freshnessRecordOf } from "./backup-freshness.js";
import type { BackupManifest } from "./backup-manifest.js";
import { freshnessRecorder } from "./backup-run.js";

vi.mock("./backup-freshness.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-freshness.js")>()),
  freshnessRecordOf: vi.fn(),
}));
vi.mock("./backup-freshness-api.js");

const MANIFEST = {} as BackupManifest;
const BODY = Buffer.from("CIPHER");
const RECORD = {
  database: "leads-db",
  manifestDigest: "digest",
  sizeBytes: 6,
  time: "2026-11-23T04:05:06.000Z",
  uploadDigest: "digest",
  uploadSizeBytes: 6,
};
const ENV = { KUBERNETES_SERVICE_HOST: "10.43.0.1" };

beforeEach(() => {
  vi.mocked(freshnessRecordOf).mockReturnValue(RECORD);
});

test("with database-backups off, a freshness recorder reads no drill evidence and writes no drill status", async () => {
  const put = vi.fn(async () => {});
  vi.mocked(inClusterFreshnessStore).mockReturnValue({
    put,
    get: vi.fn(async () => undefined),
  });
  const read = vi.fn(async () => []);

  await freshnessRecorder(ENV, {
    environment: { features: { "database-backups": false } },
    evidence: { read },
  })(MANIFEST, BODY);

  expect(read).not.toHaveBeenCalled();
  expect(freshnessRecordOf).toHaveBeenCalledWith(MANIFEST, BODY, undefined);
});

test("with database-backups on, a freshness recorder passes the drill evidence it reads into the record", async () => {
  const put = vi.fn(async () => {});
  vi.mocked(inClusterFreshnessStore).mockReturnValue({
    put,
    get: vi.fn(async () => undefined),
  });
  const evidence = [
    {
      source: "weekly-canary" as const,
      time: "2026-11-22T04:00:00.000Z",
      database: "leads-db",
      result: "passed" as const,
    },
  ];

  await freshnessRecorder(ENV, {
    environment: { features: { "database-backups": true } },
    evidence: { read: async () => evidence },
  })(MANIFEST, BODY);

  expect(freshnessRecordOf).toHaveBeenCalledWith(MANIFEST, BODY, evidence);
});

test("a freshness recorder writes the stored backup's record under its cluster name, through the in-cluster store the environment reaches", async () => {
  const put = vi.fn(async () => {});
  vi.mocked(inClusterFreshnessStore).mockReturnValue({
    put,
    get: vi.fn(async () => undefined),
  });

  await freshnessRecorder(ENV)(MANIFEST, BODY);

  expect(inClusterFreshnessStore).toHaveBeenCalledWith(ENV);
  expect(freshnessRecordOf).toHaveBeenCalledWith(MANIFEST, BODY, undefined);
  expect(put).toHaveBeenCalledWith("leads-db", JSON.stringify(RECORD));
});
