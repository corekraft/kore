import { beforeEach, expect, test, vi } from "vitest";
import { assertExpectedCluster, clusterUp } from "../cluster/index.js";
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
  clusterUp: vi.fn(),
}));
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./admission-gate.js");
vi.mock("./bootstrap-component.js");
vi.mock("./gated-release.js");
vi.mock("./live-alert-email.js");
vi.mock("./recovery-hold-refusal.js");

const local = fakeRepository({ provider: "k3d" });
const registry = fakeComponent({ name: "oci-registry", phase: "bootstrap" });
const gate = fakeComponent({ name: "gate", phase: "core" });
const filled = fakeRepository({
  provider: "k3d",
  features: { "platform-alert-keep": true },
});

let order: string[];

beforeEach(() => {
  order = [];
  const record = (name: string) => async () => void order.push(name);
  vi.mocked(assertExpectedCluster).mockImplementation(record("cluster"));
  vi.mocked(clusterUp).mockImplementation(record("cluster-up"));
  vi.mocked(closeExistingAdmissionGate).mockImplementation(
    record("close-gate"),
  );
  vi.mocked(assertNoOrphanedReleases).mockImplementation(record("orphans"));
  vi.mocked(ensureLocalSigningPublicKey).mockImplementation(
    record("signing-key"),
  );
  vi.mocked(refuseWhileHoldLive).mockImplementation(record("hold"));
  vi.mocked(bootstrapComponent).mockImplementation(
    async (_repo, _runner, c) => {
      order.push(`reconcile:${c.name}`);
    },
  );
  vi.mocked(liveAlertEmail).mockImplementation(async (repo) => {
    order.push("alert-email");
    return repo;
  });
  vi.mocked(isLocalProvider).mockImplementation(
    (environment) => environment.provider === "k3d",
  );
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "platform-alert-keep",
  );
  vi.mocked(enabledComponents).mockReturnValue([registry, gate]);
});

test("with platform-alert-keep off, bootstrap never reads the live alert email and gives the components the repository it was given", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await bootstrapControllers(local, fakeRunner().runner);
  expect(liveAlertEmail).not.toHaveBeenCalled();
  expect(
    vi.mocked(bootstrapComponent).mock.calls.map(([repo]) => repo),
  ).toEqual([local, local]);
});

test("the live alert email read runs after the cluster is checked and the live hold is refused, and before the admission gate closes", async () => {
  await bootstrapControllers(local, fakeRunner().runner, {
    refuseLiveHold: true,
  });
  expect(order.slice(0, 4)).toEqual([
    "cluster",
    "hold",
    "alert-email",
    "close-gate",
  ]);
});

test("each bootstrap component and the signing key step are given the filled repository, which is not the one bootstrap was given", async () => {
  vi.mocked(liveAlertEmail).mockResolvedValue(filled);
  await bootstrapControllers(local, fakeRunner().runner);
  expect(
    vi.mocked(bootstrapComponent).mock.calls.map(([repo]) => repo),
  ).toEqual([filled, filled]);
  expect(ensureLocalSigningPublicKey).toHaveBeenCalledWith(
    filled,
    expect.anything(),
  );
});

test("bootstrap returns the filled repository, so platform up can use it", async () => {
  vi.mocked(liveAlertEmail).mockResolvedValue(filled);
  await expect(bootstrapControllers(local, fakeRunner().runner)).resolves.toBe(
    filled,
  );
});

test("a live alert email read that fails stops bootstrap before any component and before the admission gate closes", async () => {
  vi.mocked(liveAlertEmail).mockRejectedValue(new Error("alert read failed"));
  await expect(
    bootstrapControllers(local, fakeRunner().runner),
  ).rejects.toThrow("alert read failed");
  expect(closeExistingAdmissionGate).not.toHaveBeenCalled();
  expect(bootstrapComponent).not.toHaveBeenCalled();
});
