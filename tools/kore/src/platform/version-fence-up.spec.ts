import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import { fakeRepository } from "./platform-support.js";
import { noRecordNote, readRecordedCommit } from "./version-fence-read.js";
import { checkVersionFence } from "./version-fence-up.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./version-fence-read.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./version-fence-read.js")>()),
  readRecordedCommit: vi.fn(),
  noRecordNote: vi.fn(),
}));
vi.mock("./version-fence-compare.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./version-fence-compare.js")>()),
  requireRecordedAncestor: vi.fn(),
}));

const RECORDED = "1111111111111111111111111111111111111111";
const runner = { run: vi.fn() } as unknown as Runner;

const nonprod = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
});
const local = fakeRepository({ name: "local", kubeContext: "k3d-kore-local" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("reads no record and compares no commit while the version fence flag is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(noRecordNote).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("reads no record and compares no commit on an overlay other than nonprod and prod", async () => {
  await expect(checkVersionFence(local, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("compares the run's checkout with the commit that the record holds", async () => {
  vi.mocked(readRecordedCommit).mockResolvedValue(RECORDED);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(requireRecordedAncestor).toHaveBeenCalledWith(
    nonprod,
    runner,
    RECORDED,
  );
});

test("returns the new cluster note and compares nothing when the record is missing", async () => {
  vi.mocked(readRecordedCommit).mockResolvedValue(undefined);
  vi.mocked(noRecordNote).mockResolvedValue("no record on nonprod");
  await expect(checkVersionFence(nonprod, runner)).resolves.toBe(
    "no record on nonprod",
  );
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});
