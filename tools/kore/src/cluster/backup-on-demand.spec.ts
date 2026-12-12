import { expect, test } from "vitest";
import { CommandError } from "../runtime/index.js";
import {
  activeJob,
  cluster,
  CONTEXT,
  freshnessMap,
  JOB,
  jobWith,
  NAMESPACE,
  NEW_TIME,
  noJobs,
  OLD_TIME,
  record,
  repository,
  started,
  timing,
} from "../testing/index.js";
import { runOnDemandBackup } from "./backup-on-demand.js";

test("refuses while database-backups is off, and starts no job", async () => {
  const { runner, run } = cluster({});
  await expect(
    runOnDemandBackup(
      repository({ "database-backups": false }),
      runner,
      timing(),
    ),
  ).rejects.toThrow("database-backups is off in vps");
  expect(run).not.toHaveBeenCalled();
});

test("refuses an unknown service, naming the services the backup facts hold, and reads nothing", async () => {
  const { runner, run } = cluster({});
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), service: "nope" }),
  ).rejects.toThrow(
    "no service named nope in the backup facts of vps: the services are leads, undercurrent",
  );
  expect(run).not.toHaveBeenCalled();
});

test("refuses a service that backs up no database, because it has no manifest to wait for", async () => {
  const { runner, run } = cluster({});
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
  } as never;
  await expect(
    runOnDemandBackup(repo, runner, { ...timing(), service: "frontend" }),
  ).rejects.toThrow("service frontend backs up no database in vps");
  expect(run).not.toHaveBeenCalled();
});

test("refuses a second run while a daily backup job is active, names it, and starts no job", async () => {
  const { runner, run } = cluster({
    jobs: [activeJob("kore-backup-daily-20261212030000")],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    "kore-backup-daily-20261212030000 is active in kore-backup",
  );
  expect(started(run)).toBe(false);
});

test("starts one job from the daily CronJob in kore-backup, in the environment's context", async () => {
  const { runner, run } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads"), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    ],
    create: [""],
    job: [jobWith()],
  });
  await runOnDemandBackup(repository(), runner, timing());
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "--context",
      CONTEXT,
      "create",
      "job",
      JOB,
      "--from=cronjob/kore-backup-daily",
      "-n",
      NAMESPACE,
    ],
    expect.anything(),
  );
});

test("returns the manifest facts once every backed-up database records a new freshness record", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads"), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    ],
    create: [""],
    job: [jobWith()],
  });
  const result = await runOnDemandBackup(repository(), runner, timing());
  expect(result).toEqual({
    environment: "vps",
    job: JOB,
    manifests: [record("leads", NEW_TIME), record("undercurrent", NEW_TIME)],
  });
});

test("waits only for the databases of the named service", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads"), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent")),
    ],
    create: [""],
    job: [jobWith()],
  });
  const result = await runOnDemandBackup(repository(), runner, {
    ...timing(),
    service: "leads",
  });
  expect(result.manifests).toEqual([record("leads", NEW_TIME)]);
});

test("keeps waiting, sleeping between reads, while a database has no newer record", async () => {
  const options = timing();
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads"), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    ],
    create: [""],
    job: [jobWith()],
  });
  await runOnDemandBackup(repository(), runner, options);
  expect(options.sleep).toHaveBeenCalledWith(10_000);
});

test("names a failed job by its name and reason, and the command that reads its log", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [freshnessMap(record("leads"), record("undercurrent"))],
    create: [""],
    job: [jobWith({ type: "Failed", reason: "BackoffLimitExceeded" })],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the backup job ${JOB} failed: BackoffLimitExceeded. Read its log with kubectl --context ${CONTEXT} logs job/${JOB} -n ${NAMESPACE}`,
  );
});

test("names the cluster by its context when it cannot be reached, and starts no job", async () => {
  const { runner, run } = cluster({
    jobs: [new Error("Unable to connect to the server: dial tcp")],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `could not read the backup jobs in ${CONTEXT}: Unable to connect to the server: dial tcp`,
  );
  expect(started(run)).toBe(false);
});

test("names a job that completed without recording a manifest for each database it should have", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [freshnessMap(record("leads"), record("undercurrent"))],
    create: [""],
    job: [jobWith({ type: "Complete" })],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the backup job ${JOB} completed without recording a manifest for leads, undercurrent`,
  );
});

test("stops waiting after the wait, naming the job and the command that checks it", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [freshnessMap(record("leads"), record("undercurrent"))],
    create: [""],
    job: [jobWith()],
  });
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), waitMs: 0 }),
  ).rejects.toThrow(
    `the backup job ${JOB} recorded no new manifest for leads, undercurrent within the 0-second wait; it may still be running: check it with kubectl --context ${CONTEXT} get job ${JOB} -n ${NAMESPACE}`,
  );
});

test("reads an absent freshness map as no earlier record, so any record is new", async () => {
  const absent = new CommandError("kubectl", ["get", "configmap"], {
    stdout: "",
    stderr: 'configmaps "kore-backup-freshness" not found',
    code: 1,
  });
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [
      absent,
      freshnessMap(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    ],
    create: [""],
    job: [jobWith()],
  });
  const result = await runOnDemandBackup(repository(), runner, timing());
  expect(result.manifests).toEqual([
    record("leads", NEW_TIME),
    record("undercurrent", NEW_TIME),
  ]);
});

test("names a freshness record that is not a backup record, by its database", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [JSON.stringify({ data: { leads: "{}" } })],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the freshness record of leads in ${NAMESPACE}/kore-backup-freshness is not a backup record`,
  );
});

test("a record already at the baseline time is not new, so the wait does not end on it", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads", OLD_TIME), record("undercurrent")),
    ],
    create: [""],
    job: [jobWith({ type: "Complete" })],
  });
  await expect(
    runOnDemandBackup(repository(), runner, { ...timing(), service: "leads" }),
  ).rejects.toThrow("completed without recording a manifest for leads");
});
