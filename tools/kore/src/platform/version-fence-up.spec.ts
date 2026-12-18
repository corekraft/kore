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

test("returns no note and reads nothing while the version fence flag is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(noRecordNote).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("returns no note on an overlay other than nonprod and prod while the flag is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await expect(checkVersionFence(local, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).not.toHaveBeenCalled();
});

test("returns a note that the check did not run on an overlay other than nonprod and prod, and reads nothing", async () => {
  await expect(checkVersionFence(local, runner)).resolves.toBe(
    "version fence check did not run on local: it checks only nonprod and prod. platform up goes on without it.",
  );
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(noRecordNote).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("compares the checkout with the recorded commit and returns no note on nonprod", async () => {
  vi.mocked(readRecordedCommit).mockResolvedValue(RECORDED);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(requireRecordedAncestor).toHaveBeenCalledWith(
    nonprod,
    runner,
    RECORDED,
  );
});

test("returns the note from noRecordNote and compares nothing when the record is missing", async () => {
  vi.mocked(readRecordedCommit).mockResolvedValue(undefined);
  vi.mocked(noRecordNote).mockResolvedValue("no record on nonprod");
  await expect(checkVersionFence(nonprod, runner)).resolves.toBe(
    "no record on nonprod",
  );
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});
