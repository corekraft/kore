import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  guardRollout,
  openbaoSnapshotSubject,
  rolloutBackupGate,
  RolloutBackupRefusedError,
  type OnDemandBackup,
  type RolloutBackupOptions,
} from "./rollout-backup-gate.js";
import { release } from "./rollout-backup-gate-support.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

function options(
  overrides: Partial<RolloutBackupOptions> = {},
): RolloutBackupOptions {
  return {
    environment: { features: { "database-backups": true } },
    before: release(),
    after: release(),
    databases: ["app"],
    restorable: () => ({ restorable: true }),
    takeOnDemandBackup: async (): Promise<OnDemandBackup> => ({ ok: true }),
    ...overrides,
  };
}

const backupRefused = (): Promise<OnDemandBackup> =>
  Promise.resolve({ ok: false, reason: "the target refused the upload" });

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("the gate reads no verdict and takes no backup while database-backups is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const restorable = vi.fn(() => ({ restorable: false, reason: "stale" }));
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({
      after: release({ composition: "0.0.0-ccc333" }),
      restorable,
      takeOnDemandBackup,
    }),
  );

  expect(outcome).toEqual({ outcome: "not-gated" });
  expect(restorable).not.toHaveBeenCalled();
  expect(takeOnDemandBackup).not.toHaveBeenCalled();
});

test("the gate asks whether database-backups is on for the environment it is given", async () => {
  const environment = { features: { "database-backups": true } };

  await rolloutBackupGate(options({ environment }));

  expect(featureEnabled).toHaveBeenCalledWith(environment, "database-backups");
});

test("a change to a source passes without a backup when every subject is restorable", async () => {
  const restorable = vi.fn(() => ({ restorable: true }));
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({
      after: release({ k3s: "v1.38.0+k3s1" }),
      restorable,
      takeOnDemandBackup,
    }),
  );

  expect(outcome).toEqual({
    outcome: "passed",
    changed: ["k3s"],
    backedUp: [],
  });
  expect(restorable).toHaveBeenCalledWith("app");
  expect(restorable).toHaveBeenCalledWith(openbaoSnapshotSubject);
  expect(takeOnDemandBackup).not.toHaveBeenCalled();
});

test("an unrelated change passes without reading any verdict or taking a backup", async () => {
  const restorable = vi.fn(() => ({ restorable: false, reason: "stale" }));
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({
      after: release({ unrelated: "0.0.0-ddd444" }),
      restorable,
      takeOnDemandBackup,
    }),
  );

  expect(outcome).toEqual({ outcome: "unchanged" });
  expect(restorable).not.toHaveBeenCalled();
  expect(takeOnDemandBackup).not.toHaveBeenCalled();
});

test("an unknown BEFORE counts every source as changed, so every stale subject is backed up first", async () => {
  const steps: string[] = [];

  const outcome = await rolloutBackupGate(
    options({
      before: undefined,
      databases: ["app", "reports"],
      restorable: () => ({ restorable: false, reason: "stale" }),
      takeOnDemandBackup: async (subject): Promise<OnDemandBackup> => {
        steps.push(subject);
        return { ok: true };
      },
    }),
  );

  expect(outcome).toEqual({
    outcome: "passed",
    changed: ["cloudnative-pg", "postgresql-composition", "openbao", "k3s"],
    backedUp: ["app", "reports", openbaoSnapshotSubject],
  });
  expect(steps).toEqual(["app", "reports", openbaoSnapshotSubject]);
});

test("only a stale subject is backed up on demand; a restorable one is left alone", async () => {
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({
      after: release({ openbaoChart: "0.31.0" }),
      databases: ["app", "reports"],
      restorable: (subject) => ({ restorable: subject !== "reports" }),
      takeOnDemandBackup,
    }),
  );

  expect(outcome).toEqual({
    outcome: "passed",
    changed: ["openbao"],
    backedUp: ["reports"],
  });
  expect(takeOnDemandBackup).toHaveBeenCalledOnce();
  expect(takeOnDemandBackup).toHaveBeenCalledWith("reports");
});

test("a failed on-demand backup refuses the rollout, naming what is stale, why, and the fix", async () => {
  const outcome = await rolloutBackupGate(
    options({
      after: release({ composition: "0.0.0-ccc333" }),
      restorable: () => ({
        restorable: false,
        reason: "no backup of app is under 24 hours old",
      }),
      takeOnDemandBackup: backupRefused,
    }),
  );

  expect(outcome.outcome).toBe("refused");
  const message = outcome.outcome === "refused" ? outcome.message : "";
  expect(message).toContain("PostgreSQL composition");
  expect(message).toContain("app has no restorable backup");
  expect(message).toContain("no backup of app is under 24 hours old");
  expect(message).toContain("the target refused the upload");
  expect(message).toContain("rerun the rollout");
});

test("a refusal stops at the first failed backup and takes no later backup", async () => {
  const takeOnDemandBackup = vi.fn(backupRefused);

  await rolloutBackupGate(
    options({
      after: release({ k3s: "v1.38.0+k3s1" }),
      databases: ["app", "reports"],
      restorable: () => ({ restorable: false }),
      takeOnDemandBackup,
    }),
  );

  expect(takeOnDemandBackup).toHaveBeenCalledOnce();
  expect(takeOnDemandBackup).toHaveBeenCalledWith("app");
});

test("the rollout applies no cluster change when the on-demand backup failed", async () => {
  const apply = vi.fn(async (): Promise<void> => {});

  await expect(
    guardRollout(
      options({
        after: release({ k3s: "v1.38.0+k3s1" }),
        restorable: () => ({ restorable: false }),
        takeOnDemandBackup: backupRefused,
      }),
      apply,
    ),
  ).rejects.toThrow(RolloutBackupRefusedError);
  expect(apply).not.toHaveBeenCalled();
});

test("the on-demand backup is taken before the cluster change is applied", async () => {
  const steps: string[] = [];

  await guardRollout(
    options({
      after: release({ openbaoChart: "0.31.0" }),
      restorable: () => ({ restorable: false }),
      takeOnDemandBackup: async (subject): Promise<OnDemandBackup> => {
        steps.push(`backup ${subject}`);
        return { ok: true };
      },
    }),
    async (): Promise<void> => {
      steps.push("apply");
    },
  );

  expect(steps).toEqual([
    "backup app",
    `backup ${openbaoSnapshotSubject}`,
    "apply",
  ]);
});

test("with database-backups off the rollout applies unchanged", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const apply = vi.fn(async (): Promise<void> => {});

  await guardRollout(
    options({ after: release({ k3s: "v1.38.0+k3s1" }) }),
    apply,
  );

  expect(apply).toHaveBeenCalledOnce();
});
