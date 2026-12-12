import { beforeEach, expect, test, vi } from "vitest";
import { isLocalProvider } from "../config/index.js";
import { installLocalTrust } from "../security/index.js";
import {
  bootstrapControllers,
  openApplicationAdmission,
  orphanCheckDeferred,
} from "./bootstrap.js";
import { enrollPlatformNamespaces } from "./enrollment.js";
import { applyGoldenPathPullSecrets } from "./golden-path-pull-secrets.js";
import {
  awaitArgocdDelivery,
  awaitSigninApplications,
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { platformUp } from "./up.js";
import { checkOrphansOrRemove } from "./rollout-removal.js";
import type { ReadinessEvidence } from "./readiness-manifest.js";
import { writePlatformState } from "./platform-state.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../security/index.js");
vi.mock("./bootstrap.js");
vi.mock("./golden-path-pull-secrets.js");
vi.mock("./handover.js");
vi.mock("./enrollment.js");
vi.mock("./rollout-removal.js");
vi.mock("./platform-state.js");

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
  const step = (name: string) => async () => void order.push(name);
  vi.mocked(bootstrapControllers).mockImplementation(async (repo) => {
    order.push("bootstrap");
    return repo;
  });
  vi.mocked(installLocalTrust).mockImplementation(step("trust"));
  vi.mocked(reconcileConfigurations).mockImplementation(step("configure"));
  vi.mocked(applyGoldenPathPullSecrets).mockImplementation(
    step("pull-secrets"),
  );
  vi.mocked(awaitArgocdDelivery).mockImplementation(step("delivery"));
  vi.mocked(reconcileStagedConfigurations).mockImplementation(step("staged"));
  vi.mocked(awaitSigninApplications).mockImplementation(step("signin"));
  vi.mocked(enrollPlatformNamespaces).mockImplementation(step("enroll"));
  vi.mocked(openApplicationAdmission).mockImplementation(async () => {
    order.push("open-gate");
    return openEvidence;
  });
  vi.mocked(writePlatformState).mockImplementation(async (_repo, status) => {
    order.push(`state:${status}`);
  });
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(orphanCheckDeferred).mockReturnValue(true);
  vi.mocked(checkOrphansOrRemove).mockImplementation(async () => {
    order.push("orphans");
  });
});

test("the pull secrets step runs after the configuration and the orphan check, and before the delivery wait", async () => {
  await platformUp(local, fakeRunner().runner);
  expect(order).toEqual([
    "bootstrap",
    "trust",
    "configure",
    "orphans",
    "pull-secrets",
    "delivery",
    "staged",
    "signin",
    "enroll",
    "open-gate",
    "state:ready",
  ]);
});

test("a failing pull secrets step stops up before the delivery wait, enrollment, the gate and the state", async () => {
  vi.mocked(applyGoldenPathPullSecrets).mockRejectedValueOnce(
    new Error("could not place the registry read secret"),
  );
  await expect(platformUp(local, fakeRunner().runner)).rejects.toThrow(
    "could not place the registry read secret",
  );
  expect(awaitArgocdDelivery).not.toHaveBeenCalled();
  expect(enrollPlatformNamespaces).not.toHaveBeenCalled();
  expect(writePlatformState).not.toHaveBeenCalled();
});
