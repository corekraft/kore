import { beforeEach, expect, test, vi } from "vitest";
import {
  assertExpectedCluster,
  clusterUp,
  refuseGate,
} from "../cluster/index.js";
import {
  enabledComponents,
  featureEnabled,
  isLocalProvider,
} from "../config/index.js";
import { closeExistingAdmissionGate } from "./admission-gate.js";
import { bootstrapControllers } from "./bootstrap.js";
import { liveAlertEmail } from "./live-alert-email.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../cluster/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cluster/index.js")>()),
  assertExpectedCluster: vi.fn(),
  assertRunningK3dMatchesOverlay: vi.fn(),
  clusterUp: vi.fn(),
  refuseGate: vi.fn(),
}));
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./admission-gate.js");
vi.mock("./gated-release.js");
vi.mock("./live-alert-email.js");

class RecoverRefused extends Error {}

const local = fakeRepository({ provider: "k3d" });

beforeEach(() => {
  vi.mocked(liveAlertEmail).mockImplementation(async (repo) => repo);
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(enabledComponents).mockReturnValue([]);
});

test("with recover set and database-backups on, the recover gate refuses before the cluster is checked or any command runs", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "database-backups",
  );
  vi.mocked(refuseGate).mockImplementation(() => {
    throw new RecoverRefused("kore platform up --recover is refused");
  });
  const { runner, run } = fakeRunner();

  await expect(
    bootstrapControllers(local, runner, { recover: true }),
  ).rejects.toBeInstanceOf(RecoverRefused);

  expect(refuseGate).toHaveBeenCalledWith("recover");
  expect(run).not.toHaveBeenCalled();
  expect(assertExpectedCluster).not.toHaveBeenCalled();
  expect(clusterUp).not.toHaveBeenCalled();
  expect(closeExistingAdmissionGate).not.toHaveBeenCalled();
});

test("with recover unset and database-backups on, the recover gate is not asked and the cluster is checked as before", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "database-backups",
  );

  await bootstrapControllers(local, fakeRunner().runner);

  expect(refuseGate).not.toHaveBeenCalled();
  expect(assertExpectedCluster).toHaveBeenCalled();
});

test("with recover set and database-backups off, the recover gate is not asked and the cluster is checked as before", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  await bootstrapControllers(local, fakeRunner().runner, { recover: true });

  expect(refuseGate).not.toHaveBeenCalled();
  expect(assertExpectedCluster).toHaveBeenCalled();
});
