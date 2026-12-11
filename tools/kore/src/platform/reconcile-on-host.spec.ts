import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, platformRolloutRemoveFlag } from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { withFailFast } from "./fail-fast.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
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
  helmReleaseStatus: vi.fn(),
}));
vi.mock("./readiness.js");
vi.mock("./upgrade-recovery.js");
vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

type RunMock = ReturnType<typeof fakeRunner>["run"];

const repository = fakeRepository();
const chart = fakeComponent();
const rolloutLabel = ["--labels", "kore.dev/added-by=rollout-timer"];
const onHost = { onHost: true };

const flagOn = (_environment: unknown, flag: string) =>
  flag === platformRolloutRemoveFlag;

const notFound = () =>
  new CommandError("helm", [], {
    stdout: "",
    stderr: "Error: release: not found",
    code: 1,
  });

function answerHelmStatus(
  run: RunMock,
  answer: "absent" | "deployed" | "failed" | "pending-install" | Error,
) {
  run.mockImplementation(async (command, args) => {
    if (command !== "helm" || args[0] !== "status") {
      return { stdout: "", stderr: "", code: 0 };
    }
    if (answer instanceof Error) {
      throw answer;
    }
    if (answer === "absent") {
      throw notFound();
    }
    return {
      stdout: JSON.stringify({ info: { status: answer } }),
      stderr: "",
      code: 0,
    };
  });
}

const helmCalls = (run: RunMock, subcommand: string) =>
  run.mock.calls.filter(
    ([command, args]) => command === "helm" && args[0] === subcommand,
  );

const upgradeArgs = (run: RunMock) => helmCalls(run, "upgrade")[0]?.[1];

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
});

test("a release that helm status reports as not found gets the rollout-timer label on an on-host run with the rollout-remove flag on", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "absent");
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    ...rolloutLabel,
    "--description",
    "fp-desired",
  ]);
});

test("a release that is deployed gets no rollout-timer label, so the release it already has keeps its owner", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "deployed");
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("a failed release gets no rollout-timer label, because helm status found it and the rollout timer did not add it", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "failed");
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("a pending release gets no rollout-timer label, because helm status found it", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "pending-install");
  await reconcileComponent(repository, runner, chart, onHost);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("a helm status call that fails for another reason gets no rollout-timer label, and the run still upgrades the release", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(
    run,
    new CommandError("helm", [], {
      stdout: "",
      stderr: "connection refused",
      code: 1,
    }),
  );
  await expect(
    reconcileComponent(repository, runner, chart, onHost),
  ).resolves.toBeUndefined();
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("with the rollout-remove flag off, an on-host run makes no helm status call, adds no label, and the Helm call is the same as today", async () => {
  vi.mocked(featureEnabled).mockImplementation(() => false);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "absent");
  await reconcileComponent(repository, runner, chart, onHost);
  expect(helmCalls(run, "status")).toHaveLength(0);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("a run without --on-host makes no helm status call and adds no label, even with the rollout-remove flag on", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagOn);
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "absent");
  await reconcileComponent(repository, runner, chart);
  expect(helmCalls(run, "status")).toHaveLength(0);
  expect(upgradeArgs(run)).toEqual([
    "upgrade",
    "reference",
    "--description",
    "fp-desired",
  ]);
});

test("the rollout-timer label is not part of the desired-state fingerprint, so the fingerprint is the same with the flag on and off", async () => {
  const { runner, run } = fakeRunner();
  answerHelmStatus(run, "absent");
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
