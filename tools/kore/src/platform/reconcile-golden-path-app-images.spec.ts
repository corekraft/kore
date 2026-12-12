import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { withFailFast } from "./fail-fast.js";
import { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";
import { goldenPathDeliveryRelease } from "./golden-path-delivery.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { withAbsoluteChart } from "./helm.js";
import { helmReleaseStatus, rolloutLabelArgs } from "./probe.js";
import { waitFor } from "./readiness.js";
import { reconcileConfiguration, reconcileIfNeeded } from "./reconcile.js";
import { upgradeRecovering } from "./upgrade-recovery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
  type Run,
} from "./platform-support.js";

vi.mock("./fail-fast.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fail-fast.js")>()),
  withFailFast: vi.fn(),
}));
vi.mock("./fingerprint.js");
vi.mock("./golden-path-delivery-app-images-apply.js");
vi.mock("./helm.js");
vi.mock("./probe.js");
vi.mock("./readiness.js");
vi.mock("./upgrade-recovery.js");

const flagOff = fakeRepository();
const flagOn = fakeRepository({
  features: { "golden-path-app-images": true },
});
const chart = fakeComponent();
const goldenPath = fakeComponent({ name: goldenPathDeliveryRelease });
const deployed = (description: string) =>
  JSON.stringify([{ revision: 1, status: "deployed", description }]);
const withAppImages = (tag: string): Repository => ({
  ...flagOn,
  goldenPathDelivery: {
    repoURL: "https://github.com/corekraft/kore.git",
    revision: "a".repeat(40),
    environment: "vps",
    templateImages: {},
    appImages: {
      undercurrent: { frontend: `frontend@${tag}`, bff: `bff@${tag}` },
    },
    ingress: {
      platformDomain: "kore.internal",
      gatewayClassName: "agentgateway",
    },
  },
});
const fingerprintOf = (repo: Repository) =>
  `fp-${JSON.stringify(repo.goldenPathDelivery?.appImages ?? {})}`;
const commands = (run: { mock: { calls: Parameters<Run>[] } }) =>
  run.mock.calls.map(([, args]) => args[0]);

beforeEach(() => {
  vi.mocked(rolloutLabelArgs).mockResolvedValue([]);
  vi.mocked(withFailFast).mockImplementation((_repo, runner, _c, run) =>
    run(runner),
  );
  vi.mocked(applyGoldenPathAppImages).mockImplementation(async (repo) => repo);
  vi.mocked(desiredFingerprint).mockReturnValue("fp-desired");
  vi.mocked(helmReleaseArgs).mockImplementation((_repo, c) => [
    "upgrade",
    c.name,
  ]);
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _c, args) => args);
  vi.mocked(upgradeRecovering).mockImplementation(
    async (_repository, _runner, _component, upgrade) => {
      await upgrade();
    },
  );
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
  vi.mocked(waitFor).mockResolvedValue();
});

test("with golden-path-app-images off, the golden-path release never runs the app image check, in either reconcile", async () => {
  const { runner } = fakeRunner(() => deployed("fp-desired"));
  await reconcileIfNeeded(flagOff, runner, goldenPath);
  await reconcileConfiguration(flagOff, runner, goldenPath);
  expect(applyGoldenPathAppImages).not.toHaveBeenCalled();
});

test("with golden-path-app-images on, the golden-path release runs the app image check before the skip decision, and a release matching the checked state is only waited on", async () => {
  const checked = withAppImages("new");
  vi.mocked(applyGoldenPathAppImages).mockResolvedValue(checked);
  vi.mocked(desiredFingerprint).mockImplementation(fingerprintOf);
  const { runner, run } = fakeRunner(() => deployed(fingerprintOf(checked)));
  await reconcileIfNeeded(flagOn, runner, goldenPath);
  expect(applyGoldenPathAppImages).toHaveBeenCalledWith(flagOn, runner);
  expect(
    vi.mocked(applyGoldenPathAppImages).mock.invocationCallOrder[0]!,
  ).toBeLessThan(run.mock.invocationCallOrder[0]!);
  expect(commands(run)).toEqual(["history"]);
  expect(waitFor).toHaveBeenCalledWith(checked, runner, goldenPath);
});

test("with golden-path-app-images on, a changed app image list stops the skip of reconcileIfNeeded, so the golden-path release is upgraded", async () => {
  vi.mocked(applyGoldenPathAppImages).mockResolvedValue(withAppImages("new"));
  vi.mocked(desiredFingerprint).mockImplementation(fingerprintOf);
  const { runner, run } = fakeRunner(() =>
    deployed(fingerprintOf(withAppImages("old"))),
  );
  await reconcileIfNeeded(flagOn, runner, goldenPath);
  expect(commands(run)).toEqual(["history", "upgrade"]);
});

test("with golden-path-app-images on, the golden-path configuration runs the app image check and upgrades when the app image list changed", async () => {
  vi.mocked(applyGoldenPathAppImages).mockResolvedValue(withAppImages("new"));
  vi.mocked(desiredFingerprint).mockImplementation(fingerprintOf);
  const { runner, run } = fakeRunner(() =>
    deployed(fingerprintOf(withAppImages("old"))),
  );
  await reconcileConfiguration(flagOn, runner, goldenPath);
  expect(applyGoldenPathAppImages).toHaveBeenCalledWith(flagOn, runner);
  expect(commands(run)).toEqual(["history", "upgrade"]);
});

test("a component other than the golden-path release never runs the app image check, flag on or off, in either reconcile", async () => {
  const { runner } = fakeRunner(() => deployed("fp-desired"));
  await reconcileIfNeeded(flagOn, runner, chart);
  await reconcileConfiguration(flagOn, runner, chart);
  await reconcileIfNeeded(flagOff, runner, chart);
  await reconcileConfiguration(flagOff, runner, chart);
  expect(applyGoldenPathAppImages).not.toHaveBeenCalled();
});

test("with golden-path-app-images on, an app image check error reaches the caller before any cluster call, in both reconcile hooks", async () => {
  const failure = new Error("app image digest is not signed");
  vi.mocked(applyGoldenPathAppImages).mockRejectedValue(failure);
  const { runner, run } = fakeRunner();
  await expect(reconcileIfNeeded(flagOn, runner, goldenPath)).rejects.toBe(
    failure,
  );
  await expect(reconcileConfiguration(flagOn, runner, goldenPath)).rejects.toBe(
    failure,
  );
  expect(run).not.toHaveBeenCalled();
});
