import { expect, test, vi, beforeEach } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import { assertLocalProfile, localSetup } from "./local-profile.js";
import { recording, repositoryOf } from "./proof-person.fixtures.js";

vi.mock("../cluster/index.js", () => ({
  assertExpectedCluster: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test("refuses a provider other than k3d before any cluster check, and runs nothing", async () => {
  const { calls, runner } = recording();

  await expect(
    assertLocalProfile(repositoryOf("nonprod", "managed"), runner),
  ).rejects.toThrow(
    "This step runs on the local profile only. Set `KORE_LIVE_ENVIRONMENT=local`, or leave it unset, and run the step again.",
  );
  expect(assertExpectedCluster).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
});

test("names the next step for another environment in the refusal", async () => {
  const { runner } = recording();

  await expect(
    assertLocalProfile(repositoryOf("nonprod", "managed"), runner),
  ).rejects.toThrow(
    "A run on another environment needs its own decision and its own step.",
  );
});

test("checks the expected cluster on a k3d provider", async () => {
  const repository = repositoryOf("local", "k3d");
  const { runner } = recording();

  await assertLocalProfile(repository, runner);

  expect(assertExpectedCluster).toHaveBeenCalledWith(repository, runner);
});

test("passes a failed cluster check out unchanged", async () => {
  const failure = new Error("the cluster is not the expected one");
  vi.mocked(assertExpectedCluster).mockRejectedValueOnce(failure);
  const { runner } = recording();

  await expect(
    assertLocalProfile(repositoryOf("local", "k3d"), runner),
  ).rejects.toBe(failure);
});

test("localSetup refuses a provider other than k3d and runs nothing", async () => {
  const { calls, runner } = recording();

  await expect(
    localSetup(repositoryOf("nonprod", "managed"), runner),
  ).rejects.toThrow("This step runs on the local profile only");
  expect(calls).toEqual([]);
  expect(assertExpectedCluster).not.toHaveBeenCalled();
});

test("localSetup checks the local cluster, then returns the repository and runner it was given", async () => {
  const repository = repositoryOf("local", "k3d");
  const { runner } = recording();

  await expect(localSetup(repository, runner)).resolves.toEqual({
    repository,
    runner,
  });
  expect(assertExpectedCluster).toHaveBeenCalledWith(repository, runner);
});
