import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, isLocalProvider } from "../config/index.js";
import {
  ensureGatewayNamespace,
  installLocalTrust,
} from "../security/index.js";
import {
  bootstrapControllers,
  openApplicationAdmission,
  orphanCheckDeferred,
} from "./bootstrap.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import { checkOrphansOrRemove } from "./rollout-removal.js";
import {
  awaitArgocdDelivery,
  awaitSigninApplications,
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { enrollPlatformNamespaces } from "./enrollment.js";
import type { ReadinessEvidence } from "./readiness-manifest.js";
import { platformUp } from "./up.js";
import { writePlatformState } from "./platform-state.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
  gatewayNamespaceMarksFlag: "gateway-namespace-marks",
  isLocalProvider: vi.fn(),
  platformRolloutRemoveFlag: "platform-rollout-remove",
}));
vi.mock("../security/index.js", () => ({
  ensureGatewayNamespace: vi.fn(),
  installLocalTrust: vi.fn(),
  openBootstrapNotice: vi.fn(),
}));
vi.mock("./bootstrap.js", () => ({
  bootstrapControllers: vi.fn(),
  openApplicationAdmission: vi.fn(),
  orphanCheckDeferred: vi.fn(),
}));
vi.mock("./handover.js", () => ({
  awaitArgocdDelivery: vi.fn(),
  awaitSigninApplications: vi.fn(),
  reconcileConfigurations: vi.fn(),
  reconcileStagedConfigurations: vi.fn(),
}));
vi.mock("./enrollment.js", () => ({ enrollPlatformNamespaces: vi.fn() }));
vi.mock("./gated-release.js", () => ({ assertNoOrphanedReleases: vi.fn() }));
vi.mock("./rollout-removal.js", () => ({ checkOrphansOrRemove: vi.fn() }));
vi.mock("./platform-state.js", () => ({ writePlatformState: vi.fn() }));
vi.mock("./golden-path-pull-secrets.js", () => ({
  applyGoldenPathPullSecrets: vi.fn(),
}));

const local = fakeRepository({ provider: "k3d" });
const openEvidence: ReadinessEvidence = {
  manifestVersion: 1,
  environment: "local",
  context: "k3d-kore-local",
  generation: "g",
  state: "open",
  evaluatedAt: "2026-11-14T08:00:00.000Z",
  requirements: [],
  failures: [],
};

let order: string[];

beforeEach(() => {
  order = [];
  vi.mocked(checkOrphansOrRemove).mockImplementation((repo, runner) =>
    assertNoOrphanedReleases(repo, runner),
  );
  const record = (name: string) => async () => void order.push(name);
  vi.mocked(bootstrapControllers).mockImplementation(async (repo) => {
    order.push("bootstrap");
    return repo;
  });
  vi.mocked(installLocalTrust).mockImplementation(record("trust"));
  vi.mocked(ensureGatewayNamespace).mockImplementation(record("marks"));
  vi.mocked(reconcileConfigurations).mockImplementation(record("configure"));
  vi.mocked(awaitArgocdDelivery).mockImplementation(record("delivery"));
  vi.mocked(reconcileStagedConfigurations).mockImplementation(record("staged"));
  vi.mocked(awaitSigninApplications).mockImplementation(record("signin"));
  vi.mocked(enrollPlatformNamespaces).mockImplementation(record("enroll"));
  vi.mocked(openApplicationAdmission).mockImplementation(async () => {
    order.push("open-gate");
    return openEvidence;
  });
  vi.mocked(writePlatformState).mockImplementation(async (_repo, status) => {
    order.push(`state:${status}`);
  });
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      (environment.features as Record<string, boolean> | undefined)?.[flag] ===
      true,
  );
  vi.mocked(isLocalProvider).mockImplementation(
    (environment) => environment.provider === "k3d",
  );
});

test("up hands the orphan check to itself and runs it after the configuration, before the delivery wait, when the check is deferred", async () => {
  vi.mocked(orphanCheckDeferred).mockReturnValue(true);
  vi.mocked(assertNoOrphanedReleases).mockImplementation(async () => {
    order.push("orphans");
  });
  await platformUp(local, fakeRunner().runner);
  expect(bootstrapControllers).toHaveBeenCalledWith(local, expect.anything(), {
    orphanCheck: "caller",
    refuseLiveHold: true,
    onHost: false,
    afterClusterCheck: expect.any(Function),
  });
  expect(order).toEqual([
    "bootstrap",
    "trust",
    "configure",
    "orphans",
    "delivery",
    "staged",
    "signin",
    "enroll",
    "open-gate",
    "state:ready",
  ]);
});

test("up runs the removal in place of the deferred orphan check, after the configuration, on an on-host run with the flag on", async () => {
  vi.mocked(orphanCheckDeferred).mockReturnValue(true);
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(checkOrphansOrRemove).mockImplementation(async () => {
    order.push("removal");
  });
  const { runner } = fakeRunner();
  await platformUp(local, runner, { onHost: true });
  expect(checkOrphansOrRemove).toHaveBeenCalledWith(local, runner, true);
  expect(order.slice(2, 4)).toEqual(["configure", "removal"]);
});

test("a deferred orphan refusal fails up after configuring, and leaves the gate closed and the state unwritten", async () => {
  vi.mocked(orphanCheckDeferred).mockReturnValue(true);
  vi.mocked(assertNoOrphanedReleases).mockRejectedValueOnce(
    new Error("helm uninstall agentgateway"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "helm uninstall agentgateway",
  );
  expect(order).toContain("configure");
  expect(openApplicationAdmission).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
});

test("up does not run its own orphan check when bootstrap already did it up front", async () => {
  vi.mocked(orphanCheckDeferred).mockReturnValue(false);
  await platformUp(local, fakeRunner().runner);
  expect(assertNoOrphanedReleases).not.toHaveBeenCalled();
});
