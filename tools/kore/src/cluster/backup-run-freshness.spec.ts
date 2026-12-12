import { beforeEach, expect, test, vi } from "vitest";
import { inClusterFreshnessStore } from "./backup-freshness-api.js";
import { freshnessRecordOf } from "./backup-freshness.js";
import type { BackupManifest } from "./backup-manifest.js";
import { freshnessRecorder } from "./backup-run.js";

vi.mock("./backup-freshness.js");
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

test("a freshness recorder writes the stored backup's record under its cluster name, through the in-cluster store the environment reaches", async () => {
  const put = vi.fn(async () => {});
  vi.mocked(inClusterFreshnessStore).mockReturnValue({ put });

  await freshnessRecorder(ENV)(MANIFEST, BODY);

  expect(inClusterFreshnessStore).toHaveBeenCalledWith(ENV);
  expect(freshnessRecordOf).toHaveBeenCalledWith(MANIFEST, BODY);
  expect(put).toHaveBeenCalledWith("leads-db", JSON.stringify(RECORD));
});
