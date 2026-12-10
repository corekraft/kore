import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { featureEnabled } from "../config/index.js";
import { refuseGate } from "../cluster/index.js";
import { readAppImageLock, type AppImageService } from "../images/index.js";
import { decideRecoveryHold, type RecoveryHold } from "./recovery-hold.js";
import { recoveryHoldFor, renderRecoveryHold } from "./recovery-hold-up.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../cluster/index.js");
vi.mock("../images/index.js");
vi.mock("./recovery-hold.js");

const delivering = {
  "platform-argocd-delivery": true,
  "platform-sync-window": true,
};
const appImageService: AppImageService = {
  commit: "a".repeat(40),
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/ui",
      digest: `sha256:${"a".repeat(64)}`,
    },
    bff: {
      repository: "ghcr.io/corekraft/undercurrent/api",
      digest: `sha256:${"b".repeat(64)}`,
    },
  },
};
const vps = (features: Record<string, boolean>): Repository =>
  fakeRepository({ name: "vps", provider: "managed", features }, "/repo");
const frontendHeld: RecoveryHold = {
  held: true,
  blockers: [
    {
      subject: "frontend",
      reason: "the images of frontend are not copied yet, so the hold stays",
      clearedBy: "kore images copy-app --environment vps --service frontend",
    },
  ],
};

beforeEach(() => {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) => environment.features?.[flag] === true,
  );
  vi.mocked(decideRecoveryHold).mockResolvedValue(frontendHeld);
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);
});

test("an ordinary up asks for no hold and reads nothing", async () => {
  await expect(recoveryHoldFor(vps(delivering), undefined)).resolves.toBe(
    undefined,
  );
  expect(decideRecoveryHold).not.toHaveBeenCalled();
  expect(readAppImageLock).not.toHaveBeenCalled();
  expect(refuseGate).not.toHaveBeenCalled();
});

test("a recover refuses while platform-argocd-delivery is off, and names the flag to turn on", async () => {
  await expect(
    recoveryHoldFor(vps({ "platform-sync-window": true }), true),
  ).rejects.toThrow(
    "--recover needs platform-argocd-delivery on in vps: the recovery hold is a deny sync window",
  );
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover refuses while platform-sync-window is off, and names the flag to turn on", async () => {
  await expect(
    recoveryHoldFor(vps({ "platform-argocd-delivery": true }), true),
  ).rejects.toThrow("--recover needs platform-sync-window on in vps");
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover refuses through the database gate before any decision, while database-backups is on", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      flag === "database-backups" || environment.features?.[flag] === true,
  );
  vi.mocked(refuseGate).mockImplementation(() => {
    throw new Error("kore platform up --recover is not built yet");
  });

  await expect(recoveryHoldFor(vps(delivering), true)).rejects.toThrow(
    "not built yet",
  );
  expect(refuseGate).toHaveBeenCalledWith("recover");
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover refuses while the app image lock names services, since kore has no copy check to lift the hold", async () => {
  vi.mocked(readAppImageLock).mockResolvedValueOnce({
    version: 1,
    services: { frontend: appImageService, bff: appImageService },
  });

  await expect(recoveryHoldFor(vps(delivering), true)).rejects.toThrow(
    "--recover cannot yet check that the images of frontend, bff are copied",
  );
  expect(decideRecoveryHold).not.toHaveBeenCalled();
});

test("a recover decides the hold with no database counted as restored, and no service counted as uncopied when there is no app image lock", async () => {
  await expect(recoveryHoldFor(vps(delivering), true)).resolves.toEqual(
    frontendHeld,
  );

  const decision = vi.mocked(decideRecoveryHold).mock.calls[0]![0];
  expect(decision.backedUpDatabases).toEqual([]);
  await expect(decision.isRestored("app")).resolves.toBe(false);
  await expect(decision.uncopiedServices()).resolves.toEqual([]);
});

test("the rendered hold names each blocker with the command that clears it, and says the hold is not in force while no deny window is set", () => {
  expect(renderRecoveryHold("vps", frontendHeld)).toBe(
    [
      "Recovery hold is requested in vps, but Argo CD does not deny syncs yet: the hold is not set on the configuration AppProject. Still blocking the hold:",
      "- the images of frontend are not copied yet, so the hold stays. Clear it with: kore images copy-app --environment vps --service frontend",
      "Nothing lifts the hold yet, so it stays after this run.",
    ].join("\n"),
  );
  expect(renderRecoveryHold("vps", { held: false })).toBe(
    "Recovery hold is requested in vps, and no blocker is recorded. Argo CD does not deny syncs yet: the hold is not set on the configuration AppProject.",
  );
});
