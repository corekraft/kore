import { beforeEach, expect, test, vi } from "vitest";
import { backupProgram, reportBackup } from "./backup-main.js";
import { backupConfigFromEnv } from "./backup-config.js";
import type { CanaryCheckDeps } from "./backup-drill-check.js";
import { runWeeklyRestoreDrill } from "./backup-drill.js";
import type { DrillEvidence } from "./backup-evidence.js";
import { runBackup } from "./backup-run.js";
import { s3ObjectStore } from "./backup-s3.js";
import { dumpDatabase, encryptDump } from "./backup-tools.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-config.js");
vi.mock("./backup-drill.js");
vi.mock("./backup-run.js");
vi.mock("./backup-s3.js");
vi.mock("./backup-tools.js");

const NOW = new Date("2026-12-10T03:30:00.000Z");
const WEEKLY_NOT_BUILT =
  "kore-backup --mode weekly-restore-drill is not built yet: it is gated by the flag database-backups and built by #1663, so it refuses until then";

const drillArgv = [
  "--environment",
  "vps",
  "--namespace",
  "golden-path",
  "--cluster",
  "pg-main",
  "--database",
  "app",
  "--mode",
  "weekly-restore-drill",
  "--drill-recipient",
  "age1drill",
];
const withoutRecipient = drillArgv.slice(0, -2);

const CANARY: CanaryCheckDeps = {
  list: vi.fn(),
  get: vi.fn(),
  serverMajor: vi.fn(),
  decrypt: vi.fn(),
  restore: vi.fn(),
};
const EVIDENCE: DrillEvidence = { append: vi.fn(), read: vi.fn() };
const FLAG_ON = { "database-backups": true };
const PASSED = {
  verdict: "passed" as const,
  object: "vps/golden-path/pg-main/app/x.sql.age",
  outcome: {
    recorded: true as const,
    record: {
      source: "weekly-canary" as const,
      time: NOW.toISOString(),
      database: "app",
      result: "passed" as const,
    },
  },
};

function drillProgram(
  args: readonly string[] = drillArgv,
  features: Record<string, boolean> = FLAG_ON,
) {
  const { runner, run } = fakeRunner();
  return {
    outcome: backupProgram({
      argv: args,
      env: {},
      runner,
      now: NOW,
      weeklyDrill: { features, canary: CANARY, evidence: EVIDENCE },
    }),
    run,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(backupConfigFromEnv).mockReturnValue({
    target: {
      endpoint: "https://s3.example.com",
      bucket: "backups",
      region: "eu-west-1",
      pathStyle: true,
    },
    credentials: { accessKeyId: "AK", secretAccessKey: "SK" },
    kind: "interim",
  });
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn() });
  vi.mocked(dumpDatabase).mockResolvedValue({
    plaintext: "",
    header: { postgresMajor: 17, dumpVersion: "18.1" },
  });
  vi.mocked(encryptDump).mockResolvedValue("");
});

test("with database-backups off, the weekly drill refuses before the canary is read, even when its dependencies are given", async () => {
  const { outcome, run } = drillProgram(drillArgv, {});

  await expect(outcome).rejects.toThrow(WEEKLY_NOT_BUILT);
  expect(runWeeklyRestoreDrill).not.toHaveBeenCalled();
  expect(CANARY.list).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("with database-backups on, the weekly drill runs on the job's names, its drill recipient, the environment's features and the injected dependencies, and returns its verdict", async () => {
  vi.mocked(runWeeklyRestoreDrill).mockResolvedValue(PASSED);
  const { outcome } = drillProgram();

  await expect(outcome).resolves.toEqual(PASSED);
  expect(runWeeklyRestoreDrill).toHaveBeenCalledWith({
    job: {
      environment: "vps",
      namespace: "golden-path",
      cluster: "pg-main",
      database: "app",
      drillRecipient: "age1drill",
    },
    canary: CANARY,
    environment: { name: "vps", features: FLAG_ON },
    evidence: EVIDENCE,
    now: NOW,
  });
  expect(runBackup).not.toHaveBeenCalled();
});

test("a weekly drill with no --drill-recipient names the flag and runs nothing", async () => {
  const { outcome } = drillProgram(withoutRecipient);

  await expect(outcome).rejects.toThrow("--drill-recipient is required");
  expect(runWeeklyRestoreDrill).not.toHaveBeenCalled();
});

test("the weekly drill refuses --databases and --password-dir, since it checks one canary database", async () => {
  await expect(
    drillProgram([...drillArgv, "--databases", "[]"]).outcome,
  ).rejects.toThrow(
    "the weekly restore drill checks one canary database: --databases names a list, so give --namespace, --cluster and --database instead",
  );
  await expect(
    drillProgram([...drillArgv, "--password-dir", "/keys"]).outcome,
  ).rejects.toThrow("--password-dir is only used with --databases");
  expect(runWeeklyRestoreDrill).not.toHaveBeenCalled();
});

test("a failed weekly drill exits 1 and reports its verdict, so its CronJob fails", () => {
  const log = vi.fn();
  const failed = {
    verdict: "failed" as const,
    reason: "the newest canary backup has not been written",
    outcome: PASSED.outcome,
  };

  expect(reportBackup(failed, { log, error: vi.fn() })).toBe(1);
  expect(log).toHaveBeenCalledWith(JSON.stringify(failed));
});

test("a passed weekly drill exits 0", () => {
  expect(reportBackup(PASSED, { log: vi.fn(), error: vi.fn() })).toBe(0);
});
