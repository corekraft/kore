import { beforeEach, expect, test, vi } from "vitest";
import {
  checkNewestCanary,
  DrillCheckError,
  lossWindow,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";
import { recordRestoreDrill } from "./backup-drill-record.js";
import { runWeeklyRestoreDrill } from "./backup-drill.js";

vi.mock("./backup-drill-check.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-drill-check.js")>()),
  checkNewestCanary: vi.fn(),
}));
vi.mock("./backup-drill-record.js");

const NOW = new Date("2026-12-10T03:30:00.000Z");
const ENVIRONMENT = { name: "vps", features: { "database-backups": true } };
const EVIDENCE = { append: vi.fn(), read: vi.fn() };
const NEWEST = "vps/kore-backup/canary-db/canary/2026-12-08T03-30-00Z.sql.age";

const JOB: WeeklyDrillJob = {
  environment: "vps",
  namespace: "kore-backup",
  cluster: "canary-db",
  database: "canary",
  drillRecipient: "age1drillonlyrecipient",
};

const CANARY: CanaryCheckDeps = {
  list: vi.fn(),
  get: vi.fn(),
  serverMajor: vi.fn(),
  decrypt: vi.fn(),
  restore: vi.fn(),
};
const PROBE = vi.fn(async () => {});

const RECORDED = {
  recorded: true as const,
  record: {
    source: "weekly-canary" as const,
    time: NOW.toISOString(),
    database: "canary",
    result: "passed" as const,
  },
};

function drill() {
  return runWeeklyRestoreDrill({
    job: JOB,
    canary: CANARY,
    refuseOutsidePrefix: PROBE,
    environment: ENVIRONMENT,
    evidence: EVIDENCE,
    now: NOW,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkNewestCanary).mockResolvedValue(NEWEST);
  vi.mocked(recordRestoreDrill).mockResolvedValue(RECORDED);
});

test("a canary that checks out is recorded as a passed weekly-canary drill of the canary database", async () => {
  await drill();

  expect(recordRestoreDrill).toHaveBeenCalledWith(
    { database: "canary", source: "weekly-canary", result: "passed" },
    { environment: ENVIRONMENT, now: NOW, evidence: EVIDENCE },
  );
});

test("the drill output says that a restore loses the rows written after the last dump, and that the loss window is the dump interval", async () => {
  const verdict = await drill();

  expect(verdict.lossWindow).toBe(
    "A restore loses the rows written after the last dump. The loss window is the dump interval, which is daily.",
  );
});

test("a canary that checks out reports the backup it checked and the recorded outcome", async () => {
  await expect(drill()).resolves.toEqual({
    verdict: "passed",
    lossWindow,
    object: NEWEST,
    outcome: RECORDED,
  });
});

test("the canary check is given the drill job and its dependencies, and nothing else", async () => {
  await drill();

  expect(checkNewestCanary).toHaveBeenCalledTimes(1);
  expect(checkNewestCanary).toHaveBeenCalledWith(JOB, CANARY);
});

test("a canary refusal is recorded as a failed weekly-canary drill, and the refusal's message is reported", async () => {
  const refusal = "the newest canary backup has not been written";
  vi.mocked(checkNewestCanary).mockRejectedValue(new DrillCheckError(refusal));

  const result = await drill();

  expect(recordRestoreDrill).toHaveBeenCalledWith(
    { database: "canary", source: "weekly-canary", result: "failed" },
    { environment: ENVIRONMENT, now: NOW, evidence: EVIDENCE },
  );
  expect(result).toEqual({
    verdict: "failed",
    lossWindow,
    reason: refusal,
    outcome: RECORDED,
  });
});

test("an error that is not a refusal goes up to the caller and records no drill", async () => {
  const failure = new Error("the object store is unreachable");
  vi.mocked(checkNewestCanary).mockRejectedValue(failure);

  await expect(drill()).rejects.toBe(failure);

  expect(recordRestoreDrill).not.toHaveBeenCalled();
});

test("the drill proves the read credential is refused outside the canary prefix before it reads the canary", async () => {
  await drill();

  expect(PROBE).toHaveBeenCalledTimes(1);
  expect(PROBE.mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(checkNewestCanary).mock.invocationCallOrder[0] ?? 0,
  );
});

test("a read outside the canary prefix that succeeds fails the drill, reads no canary and records a failed weekly-canary drill", async () => {
  const readable =
    "the drill S3 read credential can read the object vps/drill-refusal-probe, which is outside the canary prefix";
  PROBE.mockRejectedValue(new DrillCheckError(readable));

  await expect(drill()).resolves.toEqual({
    verdict: "failed",
    lossWindow,
    reason: readable,
    outcome: RECORDED,
  });

  expect(checkNewestCanary).not.toHaveBeenCalled();
  expect(recordRestoreDrill).toHaveBeenCalledWith(
    { database: "canary", source: "weekly-canary", result: "failed" },
    { environment: ENVIRONMENT, now: NOW, evidence: EVIDENCE },
  );
});

test("a refusal that is not HTTP 403 fails the drill, reads no canary and records a failed weekly-canary drill", async () => {
  const failure =
    "the drill could not prove that the read credential is refused for the object vps/drill-refusal-probe: HTTP 500";
  PROBE.mockRejectedValue(new DrillCheckError(failure));

  await expect(drill()).resolves.toEqual({
    verdict: "failed",
    lossWindow,
    reason: failure,
    outcome: RECORDED,
  });

  expect(checkNewestCanary).not.toHaveBeenCalled();
  expect(recordRestoreDrill).toHaveBeenCalledWith(
    { database: "canary", source: "weekly-canary", result: "failed" },
    { environment: ENVIRONMENT, now: NOW, evidence: EVIDENCE },
  );
});

test("a probe error that is not a drill refusal goes up to the caller, reads no canary and records no drill", async () => {
  const failure = new Error("the object store is unreachable");
  PROBE.mockRejectedValue(failure);

  await expect(drill()).rejects.toBe(failure);

  expect(checkNewestCanary).not.toHaveBeenCalled();
  expect(recordRestoreDrill).not.toHaveBeenCalled();
});

test("the weekly drill refuses while database-backups is off, naming the flag, and reads no canary and records no drill", async () => {
  await expect(
    runWeeklyRestoreDrill({
      job: JOB,
      canary: CANARY,
      refuseOutsidePrefix: PROBE,
      environment: { name: "vps", features: { "database-backups": false } },
      evidence: EVIDENCE,
      now: NOW,
    }),
  ).rejects.toThrow(
    "database-backups is off in vps, so the weekly canary drill ran nothing",
  );

  expect(PROBE).not.toHaveBeenCalled();
  expect(checkNewestCanary).not.toHaveBeenCalled();
  expect(recordRestoreDrill).not.toHaveBeenCalled();
});

test("a recording the flag refuses is returned in the outcome, not thrown", async () => {
  const refused = {
    recorded: false as const,
    reason: "database-backups is off in vps",
  };
  vi.mocked(recordRestoreDrill).mockResolvedValue(refused);

  await expect(drill()).resolves.toEqual({
    verdict: "passed",
    lossWindow,
    object: NEWEST,
    outcome: refused,
  });
});
