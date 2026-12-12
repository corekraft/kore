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
  noJobs,
  record,
} from "../testing/index.js";
import {
  backupJobNamespace,
  dailyBackupCronJob,
  freshnessNamespace,
} from "./backup-records.js";
import {
  readFreshness,
  readJobState,
  refuseActiveDump,
} from "./backup-on-demand-read.js";

test("reads one freshness record per database from the freshness namespace", async () => {
  const { runner, run } = cluster({
    freshness: [freshnessMap(record("leads"), record("undercurrent"))],
  });
  const records = await readFreshness(runner, CONTEXT);
  expect([...records.keys()]).toEqual(["leads", "undercurrent"]);
  expect(records.get("leads")).toEqual(record("leads"));
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["-n", freshnessNamespace]),
    expect.anything(),
  );
});

test("reads an absent freshness map as an empty map, not as an error", async () => {
  const absent = new CommandError("kubectl", ["get", "configmap"], {
    stdout: "",
    stderr:
      'Error from server (NotFound): configmaps "kore-backup-freshness" not found',
    code: 1,
  });
  const { runner } = cluster({ freshness: [absent] });
  expect((await readFreshness(runner, CONTEXT)).size).toBe(0);
});

test("names a freshness record that is not a backup record, by its database", async () => {
  const { runner } = cluster({
    freshness: [JSON.stringify({ data: { leads: "{}" } })],
  });
  await expect(readFreshness(runner, CONTEXT)).rejects.toThrow(
    `the freshness record of leads in ${freshnessNamespace}/kore-backup-freshness is not a backup record`,
  );
});

test("names the cluster by its context, and a command that checks it, when the freshness map cannot be read", async () => {
  const { runner } = cluster({
    freshness: [new Error("Unable to connect to the server")],
  });
  await expect(readFreshness(runner, CONTEXT)).rejects.toThrow(
    `could not read the freshness record in ${CONTEXT}: Unable to connect to the server. Check the cluster with kubectl --context ${CONTEXT} cluster-info`,
  );
});

test("reads a job with no completion condition as running", async () => {
  const { runner, run } = cluster({ job: [jobWith()] });
  expect(await readJobState(runner, CONTEXT, JOB)).toEqual({
    state: "running",
    reason: "",
  });
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["get", "job", JOB, "-n", backupJobNamespace]),
    expect.anything(),
  );
});

test("reads a job with a Complete condition as complete", async () => {
  const { runner } = cluster({ job: [jobWith({ type: "Complete" })] });
  expect((await readJobState(runner, CONTEXT, JOB)).state).toBe("complete");
});

test("reads a job with a Failed condition as failed, with its reason", async () => {
  const { runner } = cluster({
    job: [jobWith({ type: "Failed", reason: "BackoffLimitExceeded" })],
  });
  expect(await readJobState(runner, CONTEXT, JOB)).toEqual({
    state: "failed",
    reason: "BackoffLimitExceeded",
  });
});

test("reads a failed job with no recorded reason as failed, saying so", async () => {
  const { runner } = cluster({ job: [jobWith({ type: "Failed" })] });
  expect((await readJobState(runner, CONTEXT, JOB)).reason).toBe(
    "no reason was recorded",
  );
});

test("names the job and the cluster when the job cannot be read", async () => {
  const { runner } = cluster({ job: [new Error("connection refused")] });
  await expect(readJobState(runner, CONTEXT, JOB)).rejects.toThrow(
    `could not read the backup job ${JOB} in ${CONTEXT}: connection refused. Check the job with kubectl --context ${CONTEXT} get job ${JOB} -n ${NAMESPACE}`,
  );
});

test("names the kubectl command, and that its output is not JSON, when kubectl prints no JSON", async () => {
  const { runner } = cluster({ job: ["not json"] });
  await expect(readJobState(runner, CONTEXT, JOB)).rejects.toThrow(
    `the output of \`kubectl --context ${CONTEXT} get job ${JOB} -n ${NAMESPACE} -o json\` is not JSON: `,
  );
});

test("refuses while a daily backup job is active, naming that job", async () => {
  const { runner } = cluster({
    jobs: [activeJob(`${dailyBackupCronJob}-20261212030000`)],
  });
  await expect(refuseActiveDump(runner, CONTEXT)).rejects.toThrow(
    `the backup job ${dailyBackupCronJob}-20261212030000 is active in ${NAMESPACE}`,
  );
});

test("allows a dump when no daily backup job is active", async () => {
  const { runner } = cluster({ jobs: [noJobs] });
  await expect(refuseActiveDump(runner, CONTEXT)).resolves.toBeUndefined();
});

test("ignores an active job that the daily CronJob did not start", async () => {
  const { runner } = cluster({ jobs: [activeJob("some-other-job-1")] });
  await expect(refuseActiveDump(runner, CONTEXT)).resolves.toBeUndefined();
});

test("names the cluster by its context when the jobs cannot be listed", async () => {
  const { runner } = cluster({
    jobs: [new Error("Unable to connect to the server")],
  });
  await expect(refuseActiveDump(runner, CONTEXT)).rejects.toThrow(
    `could not read the backup jobs in ${CONTEXT}: Unable to connect to the server`,
  );
});
