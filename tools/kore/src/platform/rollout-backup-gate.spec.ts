import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  changedSources,
  releasePins,
  type ChangeSource,
  type ReleaseFiles,
  type ReleasePins,
} from "./rollout-backup-gate-pins.js";
import {
  guardRollout,
  openbaoSnapshotSubject,
  readReleaseFiles,
  rolloutBackupGate,
  RolloutBackupRefusedError,
  type OnDemandBackup,
  type RolloutBackupOptions,
} from "./rollout-backup-gate.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./rollout-backup-gate-pins.js", () => ({
  releasePins: vi.fn(),
  changedSources: vi.fn(),
}));

const noFiles: ReleaseFiles = {
  platformChartsLock: undefined,
  catalogVersions: undefined,
  openbaoValues: undefined,
  openbaoMirrorValues: undefined,
  k3sDefaults: undefined,
};

const pins: ReleasePins = {
  "cloudnative-pg": "0.29.1",
  "postgresql-composition": "0.0.0-aaa111",
  openbao: "pinned",
  k3s: "v1.37.2+k3s1",
};

const allSources: ChangeSource[] = [
  "cloudnative-pg",
  "postgresql-composition",
  "openbao",
  "k3s",
];

const paths = {
  platformChartsLock: "/release/platform-charts.lock.json",
  catalogVersions: "/release/catalog-versions.json",
  openbaoValues: "/release/openbao-values.json",
  openbaoMirrorValues: "/release/openbao-mirror-values.json",
  k3sDefaults: "/release/k3s-defaults.yaml",
};

function options(
  overrides: Partial<RolloutBackupOptions> = {},
): RolloutBackupOptions {
  return {
    environment: { features: { "database-backups": true } },
    before: noFiles,
    after: noFiles,
    databases: ["app"],
    restorable: () => ({ restorable: true }),
    takeOnDemandBackup: async (): Promise<OnDemandBackup> => ({ ok: true }),
    ...overrides,
  };
}

const backupRefused = (): Promise<OnDemandBackup> =>
  Promise.resolve({ ok: false, reason: "the target refused the upload" });

function sourcesChanged(...sources: ChangeSource[]): void {
  vi.mocked(changedSources).mockReturnValue(sources);
}

function readFailsFor(failing: string, error: Error): void {
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (path === failing) {
      throw error;
    }
    return "content";
  });
}

function fileError(code: string): Error {
  return Object.assign(new Error(`${code}: the release file cannot be read`), {
    code,
  });
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(releasePins).mockReturnValue(pins);
  sourcesChanged();
});

test("the gate reads no verdict and takes no backup while database-backups is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  sourcesChanged("k3s");
  const restorable = vi.fn(() => ({ restorable: false, reason: "stale" }));
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({ restorable, takeOnDemandBackup }),
  );

  expect(outcome).toEqual({ outcome: "not-gated" });
  expect(changedSources).not.toHaveBeenCalled();
  expect(restorable).not.toHaveBeenCalled();
  expect(takeOnDemandBackup).not.toHaveBeenCalled();
});

test("the gate asks whether database-backups is on for the environment it is given", async () => {
  const environment = { features: { "database-backups": true } };

  await rolloutBackupGate(options({ environment }));

  expect(featureEnabled).toHaveBeenCalledWith(environment, "database-backups");
});

test("the gate compares the pins read from BEFORE with those read from AFTER", async () => {
  const beforePins: ReleasePins = { ...pins, k3s: "v1.37.2+k3s1" };
  const afterPins: ReleasePins = { ...pins, k3s: "v1.38.0+k3s1" };
  const before = { ...noFiles, k3sDefaults: "before" };
  const after = { ...noFiles, k3sDefaults: "after" };
  vi.mocked(releasePins).mockImplementation((files) =>
    files === before ? beforePins : afterPins,
  );

  await rolloutBackupGate(options({ before, after }));

  expect(changedSources).toHaveBeenCalledWith(beforePins, afterPins);
});

test("a change to a source passes without a backup when every subject is restorable", async () => {
  sourcesChanged("k3s");
  const restorable = vi.fn(() => ({ restorable: true }));
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({ restorable, takeOnDemandBackup }),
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
    options({ restorable, takeOnDemandBackup }),
  );

  expect(outcome).toEqual({ outcome: "unchanged" });
  expect(restorable).not.toHaveBeenCalled();
  expect(takeOnDemandBackup).not.toHaveBeenCalled();
});

test("an unknown BEFORE is compared as undefined, so every stale subject is backed up first", async () => {
  sourcesChanged(...allSources);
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

  expect(changedSources).toHaveBeenCalledWith(undefined, pins);
  expect(outcome).toEqual({
    outcome: "passed",
    changed: allSources,
    backedUp: ["app", "reports", openbaoSnapshotSubject],
  });
  expect(steps).toEqual(["app", "reports", openbaoSnapshotSubject]);
});

test("only a stale subject is backed up on demand; a restorable one is left alone", async () => {
  sourcesChanged("openbao");
  const takeOnDemandBackup = vi.fn(async (): Promise<OnDemandBackup> => ({
    ok: true,
  }));

  const outcome = await rolloutBackupGate(
    options({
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
  sourcesChanged("postgresql-composition");

  const outcome = await rolloutBackupGate(
    options({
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
  sourcesChanged("k3s");
  const takeOnDemandBackup = vi.fn(backupRefused);

  await rolloutBackupGate(
    options({
      databases: ["app", "reports"],
      restorable: () => ({ restorable: false }),
      takeOnDemandBackup,
    }),
  );

  expect(takeOnDemandBackup).toHaveBeenCalledOnce();
  expect(takeOnDemandBackup).toHaveBeenCalledWith("app");
});

test("the rollout applies no cluster change when the on-demand backup failed", async () => {
  sourcesChanged("k3s");
  const apply = vi.fn(async (): Promise<void> => {});

  await expect(
    guardRollout(
      options({
        restorable: () => ({ restorable: false }),
        takeOnDemandBackup: backupRefused,
      }),
      apply,
    ),
  ).rejects.toThrow(RolloutBackupRefusedError);
  expect(apply).not.toHaveBeenCalled();
});

test("the on-demand backup is taken before the cluster change is applied", async () => {
  sourcesChanged("openbao");
  const steps: string[] = [];

  await guardRollout(
    options({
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

  await guardRollout(options(), apply);

  expect(apply).toHaveBeenCalledOnce();
});

test.each(["ENOENT", "EACCES", "EISDIR"])(
  "a release file whose read fails with %s is read as absent",
  async (code) => {
    readFailsFor(paths.catalogVersions, fileError(code));

    const files = await readReleaseFiles(paths);

    expect(files.catalogVersions).toBeUndefined();
    expect(files.platformChartsLock).toBe("content");
  },
);

test("a release file with no path given is read as absent, with no read of that path, and the other files are still read", async () => {
  vi.mocked(readFile).mockResolvedValue("content");
  const files = await readReleaseFiles({
    ...paths,
    platformChartsLock: undefined,
  });

  expect(files.platformChartsLock).toBeUndefined();
  expect(files.catalogVersions).toBe("content");
  expect(readFile).not.toHaveBeenCalledWith(undefined, "utf8");
  expect(readFile).toHaveBeenCalledWith(paths.catalogVersions, "utf8");
});

test("a release file whose read fails with any other code is rethrown, not read as absent", async () => {
  const error = fileError("EIO");
  readFailsFor(paths.catalogVersions, error);

  await expect(readReleaseFiles(paths)).rejects.toBe(error);
});

test("a release file whose read fails without an error code is rethrown", async () => {
  const error = new Error("the disk went away");
  readFailsFor(paths.openbaoValues, error);

  await expect(readReleaseFiles(paths)).rejects.toBe(error);
});
