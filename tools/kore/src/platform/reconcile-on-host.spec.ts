import { beforeEach, expect, test, vi } from "vitest";
import { withFailFast } from "./fail-fast.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { rolloutLabelArgs } from "./probe.js";
import { reconcileComponent } from "./reconcile.js";
import { upgradeRecovering } from "./upgrade-recovery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./fail-fast.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fail-fast.js")>()),
  withFailFast: vi.fn(),
}));
vi.mock("./fingerprint.js");
vi.mock("./helm.js");
vi.mock("./probe.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./probe.js")>()),
  rolloutLabelArgs: vi.fn(),
}));
vi.mock("./readiness.js");
vi.mock("./upgrade-recovery.js");

const repository = fakeRepository();
const chart = fakeComponent();
const label = ["--labels", "kore.dev/added-by=rollout-timer"];
const onHost = { onHost: true };

type RunMock = ReturnType<typeof fakeRunner>["run"];

const upgradeArgs = (run: RunMock) =>
  run.mock.calls.find(
    ([command, args]) => command === "helm" && args[0] === "upgrade",
  )?.[1];

beforeEach(() => {
  vi.mocked(rolloutLabelArgs).mockResolvedValue([]);
  vi.mocked(withFailFast).mockImplementation((_repo, runner, _c, run) =>
    run(runner),
  );
  vi.mocked(desiredFingerprint).mockReturnValue("fp-desired");
  vi.mocked(helmReleaseArgs).mockImplementation((_repo, c) => [
    "upgrade",
    c.name,
  ]);
  vi.mocked(helmEnv).mockReturnValue(undefined);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _c, args) => args);
  vi.mocked(upgradeRecovering).mockImplementation(
    async (_repository, _runner, _component, upgrade) => {
      await upgrade();
    },
  );
});

test("the rollout-timer label check gets the component and the on-host option, so only an on-host run can label a release", async () => {
  const { runner } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(rolloutLabelArgs).toHaveBeenCalledWith(
    repository,
    runner,
    chart,
    onHost,
  );
});

test("a label the rollout check returns goes into the Helm upgrade, before the description", async () => {
  vi.mocked(rolloutLabelArgs).mockResolvedValue(label);
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    ...label,
    "--description",
    "fp-desired",
  ]);
});

test("when the rollout check returns no label, the Helm upgrade is the same as today", async () => {
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("the rollout-timer label is not part of the desired-state fingerprint, so the fingerprint is the same with or without it", async () => {
  const { runner } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  const fingerprintWithoutLabel = [...vi.mocked(desiredFingerprint).mock.calls];
  vi.mocked(desiredFingerprint).mockClear();
  vi.mocked(rolloutLabelArgs).mockResolvedValue(label);
  await reconcileComponent(repository, runner, chart, onHost);
  expect(vi.mocked(desiredFingerprint).mock.calls).toEqual(
    fingerprintWithoutLabel,
  );
});
