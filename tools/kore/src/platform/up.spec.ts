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

vi.mock("../config/index.js");
vi.mock("../security/index.js");
vi.mock("./bootstrap.js");
vi.mock("./handover.js");
vi.mock("./enrollment.js");
vi.mock("./gated-release.js");
vi.mock("./rollout-removal.js");
vi.mock("./platform-state.js");

const local = fakeRepository({ provider: "k3d" });
const managed = fakeRepository({ provider: "managed" });
const marksOn = fakeRepository({
  provider: "managed",
  features: { "gateway-namespace-marks": true },
});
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

test("platform up bootstraps the controllers before anything else", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(order[0]).toBe("bootstrap");
});

test("platform up gives the repository that bootstrap returned to every step after it, so the later steps see the live alert settings", async () => {
  const filled = fakeRepository({
    provider: "k3d",
    features: { "platform-alert-keep": true },
  });
  vi.mocked(bootstrapControllers).mockResolvedValue(filled);
  const { runner } = fakeRunner();
  await platformUp(local, runner);
  expect(installLocalTrust).toHaveBeenCalledWith(filled, runner);
  expect(reconcileConfigurations).toHaveBeenCalledWith(filled, runner, {
    onHost: false,
  });
  expect(awaitArgocdDelivery).toHaveBeenCalledWith(filled, runner);
  expect(reconcileStagedConfigurations).toHaveBeenCalledWith(filled, runner, {
    onHost: false,
  });
  expect(awaitSigninApplications).toHaveBeenCalledWith(filled, runner);
  expect(enrollPlatformNamespaces).toHaveBeenCalledWith(filled, runner);
  expect(openApplicationAdmission).toHaveBeenCalledWith(filled, runner);
  expect(writePlatformState).toHaveBeenCalledWith(filled, "ready");
});

test("platform up with recover set hands it to the controller bootstrap, which asks the recover gate before anything else", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner, { recover: true });
  expect(bootstrapControllers).toHaveBeenCalledWith(local, runner, {
    orphanCheck: "caller",
    recover: true,
    refuseLiveHold: true,
    onHost: false,
  });
});

test("platform up with recover unset hands the controller bootstrap no recover, so up runs as before", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner);
  expect(bootstrapControllers).toHaveBeenCalledWith(local, runner, {
    orphanCheck: "caller",
    refuseLiveHold: true,
    onHost: false,
  });
  expect(order[0]).toBe("bootstrap");
});

test("a local environment installs local trust once its controllers are bootstrapped", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(order.indexOf("trust")).toBe(1);
});

test("a managed environment never installs local trust", async () => {
  await platformUp(managed, fakeRunner().runner);
  expect(installLocalTrust).not.toHaveBeenCalled();
});

test("a managed environment with the marks flag off never applies the gateway namespace marks, so its order is the order on main", async () => {
  await platformUp(managed, fakeRunner().runner);
  expect(ensureGatewayNamespace).not.toHaveBeenCalled();
  expect(order.slice(0, 2)).toEqual(["bootstrap", "configure"]);
});

test("a managed environment with the marks flag on applies the gateway namespace marks after bootstrap and before the configuration is reconciled", async () => {
  await platformUp(marksOn, fakeRunner().runner);
  expect(order.slice(0, 3)).toEqual(["bootstrap", "marks", "configure"]);
  expect(ensureGatewayNamespace).toHaveBeenCalledWith(
    marksOn,
    expect.anything(),
  );
});

test("a local environment never runs the namespace marks step on its own, so its call order is unchanged", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(ensureGatewayNamespace).not.toHaveBeenCalled();
});

test("the configuration is reconciled after trust, then the Argo CD delivery is awaited, then the staged releases start, then the golden-path sign-in Applications are awaited, then enrollment, the gate and the state", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(order).toEqual([
    "bootstrap",
    "trust",
    "configure",
    "delivery",
    "staged",
    "signin",
    "enroll",
    "open-gate",
    "state:ready",
  ]);
});

test("the configuration and the Argo CD delivery are each given the repository and runner of this run", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner);
  expect(reconcileConfigurations).toHaveBeenCalledWith(local, runner, {
    onHost: false,
  });
  expect(awaitArgocdDelivery).toHaveBeenCalledWith(local, runner);
  expect(reconcileStagedConfigurations).toHaveBeenCalledWith(local, runner, {
    onHost: false,
  });
});

test("enrollment runs after the delivery wait, and before the gate opens", async () => {
  const { runner } = fakeRunner();
  await platformUp(local, runner);
  expect(order.slice(-3)).toEqual(["enroll", "open-gate", "state:ready"]);
  expect(enrollPlatformNamespaces).toHaveBeenCalledWith(local, runner);
});

test("the platform state is written as ready last, after the gate opens", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(writePlatformState).toHaveBeenCalledWith(local, "ready");
  expect(order.at(-1)).toBe("state:ready");
});

test("a configuration failure stops up before the delivery wait, enrollment, the gate and the state", async () => {
  vi.mocked(reconcileConfigurations).mockRejectedValueOnce(
    new Error("policy crashed"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "policy crashed",
  );
  expect(awaitArgocdDelivery).not.toHaveBeenCalled();
  expect(enrollPlatformNamespaces).not.toHaveBeenCalled();
  expect(openApplicationAdmission).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
});

test("a failed bootstrap stops up before any configuration is reconciled", async () => {
  vi.mocked(bootstrapControllers).mockRejectedValueOnce(
    new Error("cluster down"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "cluster down",
  );
  expect(reconcileConfigurations).not.toHaveBeenCalled();
  expect(installLocalTrust).not.toHaveBeenCalled();
});

test("a delivery wait that fails stops up before the staged releases, enrollment, the gate and the state, so the portal never starts on an unhealthy delivery and the gate stays closed", async () => {
  vi.mocked(awaitArgocdDelivery).mockRejectedValueOnce(
    new Error(
      "Application golden-path-example is Synced and Progressing; run kubectl --context k3d-kore-local -n argocd describe application golden-path-example",
    ),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "Application golden-path-example is Synced and Progressing",
  );
  expect(reconcileStagedConfigurations).not.toHaveBeenCalled();
  expect(enrollPlatformNamespaces).not.toHaveBeenCalled();
  expect(openApplicationAdmission).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
});

test("the golden-path sign-in Applications are awaited only after the staged portal has started, so a failed portal stops up before them", async () => {
  vi.mocked(reconcileStagedConfigurations).mockRejectedValueOnce(
    new Error("statefulset/keycloak not ready"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "statefulset/keycloak not ready",
  );
  expect(awaitSigninApplications).not.toHaveBeenCalled();
});

test("a staged release that fails stops up before enrollment, the gate and the state", async () => {
  vi.mocked(reconcileStagedConfigurations).mockRejectedValueOnce(
    new Error("statefulset/keycloak not ready"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "statefulset/keycloak not ready",
  );
  expect(order).toContain("delivery");
  expect(enrollPlatformNamespaces).not.toHaveBeenCalled();
  expect(openApplicationAdmission).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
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
