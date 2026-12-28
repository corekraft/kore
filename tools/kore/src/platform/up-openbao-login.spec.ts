import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, isLocalProvider } from "../config/index.js";
import { closeBootstrapLogin, openBootstrapNotice } from "../security/index.js";
import { bootstrapControllers, openApplicationAdmission } from "./bootstrap.js";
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

const setupOpenText =
  "The OpenBao setup is still open: the account openbao-bootstrap exists. platform up removes nothing. Run kore openbao-bootstrap close after the setup succeeds, or kore openbao-bootstrap pause to stop it.";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
  gatewayNamespaceMarksFlag: "gateway-namespace-marks",
  isLocalProvider: vi.fn(),
  platformRolloutRemoveFlag: "platform-rollout-remove",
}));
vi.mock("../security/index.js", () => ({
  closeBootstrapLogin: vi.fn(),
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

beforeEach(() => {
  vi.mocked(bootstrapControllers).mockImplementation(async (repo) => repo);
  vi.mocked(reconcileConfigurations).mockResolvedValue(undefined);
  vi.mocked(reconcileStagedConfigurations).mockResolvedValue(undefined);
  vi.mocked(awaitArgocdDelivery).mockResolvedValue(undefined);
  vi.mocked(awaitSigninApplications).mockResolvedValue(undefined);
  vi.mocked(enrollPlatformNamespaces).mockResolvedValue(undefined);
  vi.mocked(openApplicationAdmission).mockResolvedValue(openEvidence);
  vi.mocked(writePlatformState).mockResolvedValue(undefined);
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(isLocalProvider).mockImplementation(
    (environment) => environment.provider === "k3d",
  );
});

test("platform up names the open setup on stderr, and removes nothing", async () => {
  vi.mocked(openBootstrapNotice).mockResolvedValue(setupOpenText);
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);

  await platformUp(local, fakeRunner().runner);

  expect(write).toHaveBeenCalledWith(expect.stringContaining(setupOpenText));
  expect(closeBootstrapLogin).not.toHaveBeenCalled();
  write.mockRestore();
});

test("platform up writes no open-setup notice when no account is open", async () => {
  vi.mocked(openBootstrapNotice).mockResolvedValue(undefined);
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);

  await platformUp(local, fakeRunner().runner);

  expect(write).not.toHaveBeenCalledWith(expect.stringContaining("still open"));
  write.mockRestore();
});

test("platform up goes on when the open-setup read fails, and says in one line that the read failed", async () => {
  vi.mocked(openBootstrapNotice).mockRejectedValue(
    new Error("kubectl: connection refused"),
  );
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);

  await expect(platformUp(local, fakeRunner().runner)).resolves.toBeUndefined();

  expect(write).toHaveBeenCalledWith(
    expect.stringContaining("could not be read"),
  );
  write.mockRestore();
});
