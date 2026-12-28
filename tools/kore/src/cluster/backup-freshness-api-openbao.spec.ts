import { expect, test, vi } from "vitest";
import { openbaoSnapshotRecorderOf } from "./backup-freshness-api.js";
import { freshnessStore } from "./backup-freshness-store.js";
import { openbaoSnapshotRecordOf } from "./backup-freshness.js";
import type { OpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";

vi.mock("./backup-freshness-store.js");
vi.mock("./backup-freshness.js");

const ENV = { KUBERNETES_SERVICE_HOST: "10.43.0.1" };
const MANIFEST = {
  contents: { cluster: "openbao" },
} as unknown as OpenBaoSnapshotManifest;
const BODY = Buffer.from("armored snapshot");
const RECORD = {
  database: "openbao",
  manifestDigest: "manifest-digest",
  sizeBytes: 12,
  time: "2026-11-23T04:05:06.000Z",
  uploadDigest: "upload-digest",
  uploadSizeBytes: 16,
};

test("the snapshot recorder stores the record under the cluster key, as the record names it", async () => {
  const put = vi.fn(async () => undefined);
  vi.mocked(freshnessStore).mockReturnValue({
    put,
    get: vi.fn(async () => undefined),
  });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);

  expect(openbaoSnapshotRecordOf).toHaveBeenCalledWith(MANIFEST, BODY);
  expect(put).toHaveBeenCalledWith("openbao", JSON.stringify(RECORD));
});

test("a refused write of the snapshot record rejects, so the run does not report a record that was not stored", async () => {
  vi.mocked(freshnessStore).mockReturnValue({
    put: vi.fn(async () => {
      throw new Error("the freshness store refused the write");
    }),
    get: vi.fn(async () => undefined),
  });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await expect(openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY)).rejects.toThrow(
    "the freshness store refused the write",
  );
});

test("a run that finishes after a newer run keeps the newer stored record, and writes nothing", async () => {
  const put = vi.fn(async () => undefined);
  const get = vi.fn(async () =>
    JSON.stringify({ ...RECORD, time: "2026-11-23T05:00:00.000Z" }),
  );
  vi.mocked(freshnessStore).mockReturnValue({ put, get });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);

  expect(get).toHaveBeenCalledWith("openbao");
  expect(put).not.toHaveBeenCalled();
});

test("a run newer than the stored record replaces it", async () => {
  const put = vi.fn(async () => undefined);
  const get = vi.fn(async () =>
    JSON.stringify({ ...RECORD, time: "2026-11-23T03:00:00.000Z" }),
  );
  vi.mocked(freshnessStore).mockReturnValue({ put, get });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);

  expect(put).toHaveBeenCalledWith("openbao", JSON.stringify(RECORD));
});
