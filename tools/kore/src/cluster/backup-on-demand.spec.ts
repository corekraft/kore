import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  CONTEXT,
  JOB,
  NAMESPACE,
  NEW_TIME,
  OLD_TIME,
  record,
  repository,
  timing,
} from "../testing/index.js";
import {
  errorText,
  kubectl,
  readFreshness,
  readJobState,
  refuseActiveDump,
  type JobState,
} from "./backup-on-demand-read.js";
import { runOnDemandBackup } from "./backup-on-demand.js";
import type { FreshnessRecord } from "./backup-records.js";

vi.mock("./backup-on-demand-read.js");
vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const runner = {} as Runner;

function freshness(
  ...records: FreshnessRecord[]
): Map<string, FreshnessRecord> {
  return new Map(records.map((item) => [item.database, item]));
}

function state(value: JobState["state"], reason = ""): JobState {
  return { state: value, reason };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(errorText).mockImplementation((error: unknown) =>
    error instanceof Error ? error.message : String(error),
  );
  vi.mocked(refuseActiveDump).mockResolvedValue(undefined);
  vi.mocked(kubectl).mockResolvedValue("");
  vi.mocked(readFreshness).mockResolvedValue(new Map());
  vi.mocked(readJobState).mockResolvedValue(state("running"));
});

test("refuses while database-backups is off, and reads nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await expect(
    runOnDemandBackup(
      repository({ "database-backups": false }),
      runner,
      timing(),
    ),
  ).rejects.toThrow("database-backups is off in vps");
  expect(refuseActiveDump).not.toHaveBeenCalled();
  expect(kubectl).not.toHaveBeenCalled();
});

test("refuses an unknown service, naming the services the backup facts hold, and reads nothing", async () => {
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), service: "nope" }),
  ).rejects.toThrow(
    "no service named nope in the backup facts of vps: the services are leads, undercurrent",
  );
  expect(refuseActiveDump).not.toHaveBeenCalled();
});

test("refuses a service that backs up no database, because it has no manifest to wait for", async () => {
  const repo = {
    environment: {
      name: "vps",
      kubeContext: CONTEXT,
      features: { "database-backups": true },
    },
    backupFacts: {
      targetKind: "off-host",
      services: { frontend: { hasData: false } },
    },
  } as unknown as Repository;
  await expect(
    runOnDemandBackup(repo, runner, { ...timing(), service: "frontend" }),
  ).rejects.toThrow("service frontend backs up no database in vps");
  expect(refuseActiveDump).not.toHaveBeenCalled();
});

test("stops before it starts a job when the reader refuses an active daily backup job", async () => {
  vi.mocked(refuseActiveDump).mockRejectedValue(
    new Error(
      `the backup job kore-backup-daily-20261212030000 is active in ${NAMESPACE}, so a second dump would run beside it`,
    ),
  );
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    "the backup job kore-backup-daily-20261212030000 is active in kore-backup",
  );
  expect(kubectl).not.toHaveBeenCalled();
});

test("starts one job from the daily CronJob in kore-backup, in the environment's context", async () => {
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(freshness(record("leads"), record("undercurrent")))
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    );
  await runOnDemandBackup(repository(), runner, timing());
  expect(kubectl).toHaveBeenCalledWith(runner, CONTEXT, [
    "create",
    "job",
    JOB,
    "--from=cronjob/kore-backup-daily",
    "-n",
    NAMESPACE,
  ]);
});

test("names a backup job that cannot be started, with the CronJob to check", async () => {
  vi.mocked(kubectl).mockRejectedValue(
    new Error("the server rejected the job"),
  );
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `could not start a backup job in ${CONTEXT}: the server rejected the job. The CronJob kore-backup-daily must exist in ${NAMESPACE}; check it with kubectl --context ${CONTEXT} get cronjob kore-backup-daily -n ${NAMESPACE}`,
  );
});

test("reads the freshness record of the environment's context as the baseline before the job starts", async () => {
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(freshness(record("leads"), record("undercurrent")))
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    );
  await runOnDemandBackup(repository(), runner, timing());
  expect(readFreshness).toHaveBeenNthCalledWith(1, runner, CONTEXT);
});

test("returns the manifest facts once every backed-up database records a new freshness record", async () => {
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(freshness(record("leads"), record("undercurrent")))
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    );
  const result = await runOnDemandBackup(repository(), runner, timing());
  expect(result).toEqual({
    environment: "vps",
    job: JOB,
    manifests: [record("leads", NEW_TIME), record("undercurrent", NEW_TIME)],
  });
});

test("waits only for the databases of the named service", async () => {
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(freshness(record("leads"), record("undercurrent")))
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent")),
    );
  const result = await runOnDemandBackup(repository(), runner, {
    ...timing(),
    service: "leads",
  });
  expect(result.manifests).toEqual([record("leads", NEW_TIME)]);
});

test("keeps waiting, sleeping between reads, while a database has no newer record", async () => {
  const options = timing();
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(freshness(record("leads"), record("undercurrent")))
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent")),
    )
    .mockResolvedValueOnce(
      freshness(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    );
  await runOnDemandBackup(repository(), runner, options);
  expect(options.sleep).toHaveBeenCalledWith(10_000);
});

test("names a failed job by its name and reason, and the command that reads its log", async () => {
  vi.mocked(readFreshness).mockResolvedValueOnce(
    freshness(record("leads"), record("undercurrent")),
  );
  vi.mocked(readJobState).mockResolvedValue(
    state("failed", "BackoffLimitExceeded"),
  );
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the backup job ${JOB} failed: BackoffLimitExceeded. Read its log with kubectl --context ${CONTEXT} logs job/${JOB} -n ${NAMESPACE}`,
  );
});

test("names a job that completed without recording a manifest for each database it should have", async () => {
  vi.mocked(readFreshness).mockResolvedValueOnce(
    freshness(record("leads"), record("undercurrent")),
  );
  vi.mocked(readJobState).mockResolvedValue(state("complete"));
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the backup job ${JOB} completed without recording a manifest for leads, undercurrent`,
  );
});

test("stops waiting after the wait, naming the job and the command that checks it", async () => {
  vi.mocked(readFreshness).mockResolvedValueOnce(
    freshness(record("leads"), record("undercurrent")),
  );
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), waitMs: 0 }),
  ).rejects.toThrow(
    `the backup job ${JOB} recorded no new manifest for leads, undercurrent within the 0-second wait; it may still be running: check it with kubectl --context ${CONTEXT} get job ${JOB} -n ${NAMESPACE}`,
  );
});

test("a record already at the baseline time is not new, so the wait does not end on it", async () => {
  vi.mocked(readFreshness)
    .mockResolvedValueOnce(
      freshness(record("leads", OLD_TIME), record("undercurrent")),
    )
    .mockResolvedValueOnce(
      freshness(record("leads", OLD_TIME), record("undercurrent")),
    );
  vi.mocked(readJobState).mockResolvedValue(state("complete"));
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), service: "leads" }),
  ).rejects.toThrow("completed without recording a manifest for leads");
});
