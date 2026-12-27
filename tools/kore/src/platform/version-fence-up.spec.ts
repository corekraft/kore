import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import { fakeRepository } from "./platform-support.js";
import { noRecordNote, readRecordedCommit } from "./version-fence-read.js";
import { readResetMarker } from "./version-fence-reset.js";
import { checkVersionFence } from "./version-fence-up.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./version-fence-reset.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./version-fence-reset.js")>()),
  readResetMarker: vi.fn(),
}));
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
const OTHER = "3333333333333333333333333333333333333333";
const runner = { run: vi.fn() } as unknown as Runner;
const marker = {
  by: "release owner",
  reason: "nonprod was reset after a fork",
  recordedCommit: RECORDED,
};

const nonprod = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
});
const prod = fakeRepository({ name: "prod", kubeContext: "kore-prod" });
const local = fakeRepository({ name: "local", kubeContext: "k3d-kore-local" });

const FLAG = "platform-up-version-fence";

function fenceFlag(repository: Repository, on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      on && environment === repository.environment && flag === FLAG,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("returns no note and reads nothing while the version fence flag is off for the overlay", async () => {
  fenceFlag(nonprod, false);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(featureEnabled).toHaveBeenCalledWith(nonprod.environment, FLAG);
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(noRecordNote).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("returns no note and reads nothing on local while the version fence flag is off for local", async () => {
  fenceFlag(local, false);
  await expect(checkVersionFence(local, runner)).resolves.toBeUndefined();
  expect(featureEnabled).toHaveBeenCalledWith(local.environment, FLAG);
  expect(readRecordedCommit).not.toHaveBeenCalled();
});

test("returns a note that the check did not run on local, and reads nothing, while the flag is on for local", async () => {
  fenceFlag(local, true);
  await expect(checkVersionFence(local, runner)).resolves.toBe(
    "version fence check did not run on local: it checks only nonprod and prod. platform up goes on without it.",
  );
  expect(readRecordedCommit).not.toHaveBeenCalled();
  expect(noRecordNote).not.toHaveBeenCalled();
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("compares the checkout with the commit read from nonprod and returns no note", async () => {
  fenceFlag(nonprod, true);
  vi.mocked(readRecordedCommit).mockImplementation(async (repository, given) =>
    repository === nonprod && given === runner ? RECORDED : undefined,
  );
  await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).toHaveBeenCalledWith(nonprod, runner);
  expect(requireRecordedAncestor).toHaveBeenCalledWith(
    nonprod,
    runner,
    RECORDED,
  );
  expect(noRecordNote).not.toHaveBeenCalled();
});

test("compares the checkout with the commit read from prod and returns no note", async () => {
  fenceFlag(prod, true);
  vi.mocked(readRecordedCommit).mockImplementation(async (repository, given) =>
    repository === prod && given === runner ? RECORDED : undefined,
  );
  await expect(checkVersionFence(prod, runner)).resolves.toBeUndefined();
  expect(readRecordedCommit).toHaveBeenCalledWith(prod, runner);
  expect(requireRecordedAncestor).toHaveBeenCalledWith(prod, runner, RECORDED);
  expect(noRecordNote).not.toHaveBeenCalled();
});

test("lets a run with a valid marker past an older commit, and prints the by and reason keys", async () => {
  fenceFlag(nonprod, true);
  vi.mocked(readResetMarker).mockResolvedValue(marker);
  vi.mocked(readRecordedCommit).mockResolvedValue(RECORDED);
  await expect(checkVersionFence(nonprod, runner)).resolves.toBe(
    "the version record on nonprod is reset by release owner, reason: nonprod was reset after a fork. platform up writes the record at generation plus one, and this run's commit may be older than 1111111111111111111111111111111111111111, the commit the record holds.",
  );
  expect(readResetMarker).toHaveBeenCalledWith(nonprod);
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});

test("still refuses an older commit when the checkout has no marker", async () => {
  fenceFlag(nonprod, true);
  vi.mocked(readResetMarker).mockResolvedValue(undefined);
  vi.mocked(readRecordedCommit).mockResolvedValue(RECORDED);
  vi.mocked(requireRecordedAncestor).mockRejectedValue(new Error("refused"));
  await expect(checkVersionFence(nonprod, runner)).rejects.toThrow("refused");
  expect(requireRecordedAncestor).toHaveBeenCalledWith(
    nonprod,
    runner,
    RECORDED,
  );
});

test("still refuses an older commit when the marker names another commit than the record holds", async () => {
  fenceFlag(nonprod, true);
  vi.mocked(readResetMarker).mockResolvedValue({
    ...marker,
    recordedCommit: OTHER,
  });
  vi.mocked(readRecordedCommit).mockResolvedValue(RECORDED);
  vi.mocked(requireRecordedAncestor).mockRejectedValue(new Error("refused"));
  await expect(checkVersionFence(nonprod, runner)).rejects.toThrow("refused");
  expect(requireRecordedAncestor).toHaveBeenCalledWith(
    nonprod,
    runner,
    RECORDED,
  );
});

test("reads no marker while the version fence flag is off for the overlay", async () => {
  fenceFlag(nonprod, false);
  await checkVersionFence(nonprod, runner);
  expect(readResetMarker).not.toHaveBeenCalled();
});

test("returns the note that noRecordNote gives for nonprod and compares nothing when the record is missing", async () => {
  fenceFlag(nonprod, true);
  vi.mocked(readRecordedCommit).mockResolvedValue(undefined);
  vi.mocked(noRecordNote).mockImplementation(async (repository, given) =>
    repository === nonprod && given === runner
      ? "no record on nonprod"
      : "wrong input",
  );
  await expect(checkVersionFence(nonprod, runner)).resolves.toBe(
    "no record on nonprod",
  );
  expect(readRecordedCommit).toHaveBeenCalledWith(nonprod, runner);
  expect(noRecordNote).toHaveBeenCalledWith(nonprod, runner);
  expect(requireRecordedAncestor).not.toHaveBeenCalled();
});
