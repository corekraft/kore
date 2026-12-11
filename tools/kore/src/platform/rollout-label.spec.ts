import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, platformRolloutRemoveFlag } from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { rolloutLabelArgs } from "./rollout-label.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const repository = fakeRepository();
const chart = fakeComponent();
const onHost = { onHost: true };
const label = ["--labels", "kore.dev/added-by=rollout-timer"];

const flagOn = (_environment: unknown, flag: string) =>
  flag === platformRolloutRemoveFlag;

const notFound = () =>
  new CommandError("helm", [], {
    stdout: "",
    stderr: "Error: release: not found",
    code: 1,
  });

beforeEach(() => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
});

test("a release that helm status reports as not found gets the rollout-timer label", async () => {
  const { runner, run } = fakeRunner();
  run.mockRejectedValueOnce(notFound());
  await expect(
    rolloutLabelArgs(repository, runner, chart, onHost),
  ).resolves.toEqual(label);
});

test("a release that helm status reads, in any state, gets no label", async () => {
  const { runner } = fakeRunner(() =>
    JSON.stringify({ info: { status: "failed" } }),
  );
  await expect(
    rolloutLabelArgs(repository, runner, chart, onHost),
  ).resolves.toEqual([]);
});

test("a helm status call that fails for another reason gets no label, so a probe error never labels a release", async () => {
  const { runner, run } = fakeRunner();
  run.mockRejectedValueOnce(
    new CommandError("helm", [], {
      stdout: "",
      stderr: "connection refused",
      code: 1,
    }),
  );
  await expect(
    rolloutLabelArgs(repository, runner, chart, onHost),
  ).resolves.toEqual([]);
});

test("a fault that is not a command error propagates, so a programming fault is not hidden as a missing label", async () => {
  const { runner, run } = fakeRunner();
  run.mockRejectedValueOnce(new TypeError("runner is not a function"));
  await expect(
    rolloutLabelArgs(repository, runner, chart, onHost),
  ).rejects.toThrow("runner is not a function");
});

test("with the rollout-remove flag off, no helm status call is made and no label is added", async () => {
  vi.mocked(featureEnabled).mockImplementation(() => false);
  const { runner, run } = fakeRunner();
  await expect(
    rolloutLabelArgs(repository, runner, chart, onHost),
  ).resolves.toEqual([]);
  expect(run).not.toHaveBeenCalled();
});

test("a run without --on-host makes no helm status call and adds no label", async () => {
  const { runner, run } = fakeRunner();
  await expect(
    rolloutLabelArgs(repository, runner, chart, {}),
  ).resolves.toEqual([]);
  expect(run).not.toHaveBeenCalled();
});

test("a manifest component gets no label and no helm status call", async () => {
  const { runner, run } = fakeRunner();
  const manifest = fakeComponent({ kind: "manifest" });
  await expect(
    rolloutLabelArgs(repository, runner, manifest, onHost),
  ).resolves.toEqual([]);
  expect(run).not.toHaveBeenCalled();
});
