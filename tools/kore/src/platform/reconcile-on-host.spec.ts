import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, platformRolloutRemoveFlag } from "../config/index.js";
import { withFailFast } from "./fail-fast.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { helmReleaseStatus } from "./probe.js";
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
vi.mock("./probe.js");
vi.mock("./readiness.js");
vi.mock("./upgrade-recovery.js");
vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const repository = fakeRepository();
const chart = fakeComponent();
const rolloutLabel = ["--labels", "kore.dev/added-by=rollout-timer"];
const onHost = { onHost: true };

const flagOn = (_environment: unknown, flag: string) =>
  flag === platformRolloutRemoveFlag;

beforeEach(() => {
  vi.mocked(featureEnabled).mockImplementation(() => false);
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
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
});

const upgradeArgs = (run: ReturnType<typeof fakeRunner>["run"]) =>
  run.mock.calls.find(([command]) => command === "helm")?.[1];

test("a release that is not installed yet gets the rollout-timer label on an on-host run with the rollout-remove flag on", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  vi.mocked(helmReleaseStatus).mockResolvedValue(undefined);
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    ...rolloutLabel,
    "--description",
    "fp-desired",
  ]);
});

test("a release that is already installed gets no rollout-timer label, so the release it already has keeps its owner", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("with the rollout-remove flag off, an on-host run adds no label and the Helm call is the same as today", async () => {
  vi.mocked(featureEnabled).mockImplementation(() => false);
  vi.mocked(helmReleaseStatus).mockResolvedValue(undefined);
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("a run without --on-host adds no label, even with the rollout-remove flag on", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  vi.mocked(helmReleaseStatus).mockResolvedValue(undefined);
  const { runner, run } = fakeRunner();
  await reconcileComponent(repository, runner, chart);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("the rollout-timer label is not part of the desired-state fingerprint, so the fingerprint is the same with the flag on and off", async () => {
  vi.mocked(helmReleaseStatus).mockResolvedValue(undefined);
  const { runner } = fakeRunner();
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  await reconcileComponent(repository, runner, chart, onHost);
  const fingerprintWithFlagOn = [...vi.mocked(desiredFingerprint).mock.calls];
  vi.mocked(desiredFingerprint).mockClear();
  vi.mocked(featureEnabled).mockImplementation(() => false);
  await reconcileComponent(repository, runner, chart, onHost);
  expect(vi.mocked(desiredFingerprint).mock.calls).toEqual(
    fingerprintWithFlagOn,
  );
});
