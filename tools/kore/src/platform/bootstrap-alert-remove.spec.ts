import { beforeEach, expect, test, vi } from "vitest";
import {
  assertExpectedCluster,
  assertManagedCluster,
} from "../cluster/index.js";
import {
  enabledComponents,
  featureEnabled,
  isLocalProvider,
} from "../config/index.js";
import { ensureLocalSigningPublicKey } from "../images/index.js";
import { closeExistingAdmissionGate } from "./admission-gate.js";
import { bootstrapControllers } from "./bootstrap.js";
import { bootstrapComponent } from "./bootstrap-component.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import { liveAlertEmail } from "./live-alert-email.js";
import { refuseWhileHoldLive } from "./recovery-hold-refusal.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../cluster/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cluster/index.js")>()),
  assertExpectedCluster: vi.fn(),
  assertManagedCluster: vi.fn(),
  assertRunningK3dMatchesOverlay: vi.fn(),
  clusterUp: vi.fn(),
  refuseGate: vi.fn(),
}));
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./admission-gate.js");
vi.mock("./bootstrap-component.js");
vi.mock("./gated-release.js");
vi.mock("./live-alert-email.js");
vi.mock("./recovery-hold-refusal.js");

const local = fakeRepository({ provider: "k3d" });
const managed = fakeRepository({ provider: "managed" });
const registry = fakeComponent({ name: "oci-registry", phase: "bootstrap" });
const gate = fakeComponent({ name: "gate", phase: "core" });

beforeEach(() => {
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
  vi.mocked(assertManagedCluster).mockImplementation((repo, runner) =>
    assertExpectedCluster(repo, runner),
  );
  vi.mocked(closeExistingAdmissionGate).mockResolvedValue(undefined);
  vi.mocked(assertNoOrphanedReleases).mockResolvedValue(undefined);
  vi.mocked(ensureLocalSigningPublicKey).mockResolvedValue(undefined);
  vi.mocked(refuseWhileHoldLive).mockResolvedValue(undefined);
  vi.mocked(bootstrapComponent).mockResolvedValue(undefined);
  vi.mocked(liveAlertEmail).mockImplementation(async (repo) => repo);
  vi.mocked(isLocalProvider).mockImplementation(
    (environment) => environment.provider === "k3d",
  );
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "platform-alert-keep",
  );
  vi.mocked(enabledComponents).mockReturnValue([registry, gate]);
});

test("with platform-alert-keep on and the remove option set, bootstrap never reads the live alert email", async () => {
  await bootstrapControllers(local, fakeRunner().runner, {
    removeAlertDelivery: true,
  });
  expect(liveAlertEmail).not.toHaveBeenCalled();
});

test("with platform-alert-keep on and the remove option set, the admission gate and each component get the repository bootstrap was given", async () => {
  await bootstrapControllers(local, fakeRunner().runner, {
    removeAlertDelivery: true,
  });
  expect(closeExistingAdmissionGate).toHaveBeenCalledWith(
    local,
    expect.anything(),
  );
  expect(
    vi.mocked(bootstrapComponent).mock.calls.map(([repo]) => repo),
  ).toEqual([local, local]);
});

test("with platform-alert-keep on and no remove option, bootstrap still reads the live alert email", async () => {
  await bootstrapControllers(local, fakeRunner().runner);
  expect(liveAlertEmail).toHaveBeenCalledTimes(1);
});

test("with platform-alert-keep on and the remove option set to false, bootstrap still reads the live alert email", async () => {
  await bootstrapControllers(local, fakeRunner().runner, {
    removeAlertDelivery: false,
  });
  expect(liveAlertEmail).toHaveBeenCalledTimes(1);
});

test("with platform-alert-keep off and the remove option set, bootstrap never reads the live alert email", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await bootstrapControllers(local, fakeRunner().runner, {
    removeAlertDelivery: true,
  });
  expect(liveAlertEmail).not.toHaveBeenCalled();
});

test("with the remove option set, a failed cluster check stops bootstrap before any component and before the admission gate closes", async () => {
  vi.mocked(assertExpectedCluster).mockRejectedValue(
    new Error("cluster unreachable"),
  );
  await expect(
    bootstrapControllers(managed, fakeRunner().runner, {
      removeAlertDelivery: true,
    }),
  ).rejects.toThrow("cluster unreachable");
  expect(closeExistingAdmissionGate).not.toHaveBeenCalled();
  expect(bootstrapComponent).not.toHaveBeenCalled();
  expect(liveAlertEmail).not.toHaveBeenCalled();
});
