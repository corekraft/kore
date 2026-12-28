import { expect, test, vi } from "vitest";
import { openbaoSnapshotRecorderOf } from "./backup-freshness-api.js";
import {
  freshnessStore,
  type FreshnessStore,
} from "./backup-freshness-store.js";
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
  vi.mocked(freshnessStore).mockReturnValue({ put });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);

  expect(openbaoSnapshotRecordOf).toHaveBeenCalledWith(MANIFEST, BODY);
  expect(put).toHaveBeenCalledWith(
    "openbao",
    JSON.stringify(RECORD),
    expect.any(Function),
  );
});

test("a refused write of the snapshot record rejects, so the run does not report a record that was not stored", async () => {
  vi.mocked(freshnessStore).mockReturnValue({
    put: vi.fn(async () => {
      throw new Error("the freshness store refused the write");
    }),
  });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await expect(openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY)).rejects.toThrow(
    "the freshness store refused the write",
  );
});

test("the snapshot recorder writes over a stored record only when that record is older than its run", async () => {
  const put = vi.fn<FreshnessStore["put"]>(async () => undefined);
  vi.mocked(freshnessStore).mockReturnValue({ put });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);
  const replaceWhen = put.mock.calls[0]![2]!;

  expect(
    replaceWhen(
      JSON.stringify({ ...RECORD, time: "2026-11-23T05:00:00.000Z" }),
    ),
  ).toBe(false);
  expect(
    replaceWhen(
      JSON.stringify({ ...RECORD, time: "2026-11-23T03:00:00.000Z" }),
    ),
  ).toBe(true);
});

test("a stored record with no readable time is replaced by the run", async () => {
  const put = vi.fn<FreshnessStore["put"]>(async () => undefined);
  vi.mocked(freshnessStore).mockReturnValue({ put });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);
  const replaceWhen = put.mock.calls[0]![2]!;

  expect(replaceWhen(JSON.stringify({ database: "openbao" }))).toBe(true);
});
