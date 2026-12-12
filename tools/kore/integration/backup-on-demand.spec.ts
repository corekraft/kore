import { expect, test } from "vitest";
import { runOnDemandBackup } from "../src/cluster/index.js";
import {
  activeJob,
  cluster,
  CONTEXT,
  freshnessMap,
  JOB,
  jobWith,
  NEW_TIME,
  noJobs,
  record,
  repository,
  timing,
} from "../src/testing/index.js";

function verbs(run: { mock: { calls: unknown[][] } }): string[] {
  return run.mock.calls.map((call) => {
    const args = call[1] as string[];
    return args.slice(2, 4).join(" ");
  });
}

test("starts the daily job once, waits for its manifests, and returns their facts", async () => {
  const { runner, run } = cluster({
    jobs: [noJobs],
    freshness: [
      freshnessMap(record("leads"), record("undercurrent")),
      freshnessMap(record("leads", NEW_TIME), record("undercurrent", NEW_TIME)),
    ],
    create: [""],
    job: [jobWith()],
  });
  const result = await runOnDemandBackup(repository(), runner, timing());
  expect(verbs(run)).toEqual([
    "get jobs",
    "get configmap",
    "create job",
    "get job",
    "get configmap",
  ]);
  expect(result.job).toBe(JOB);
  expect(result.manifests).toEqual([
    record("leads", NEW_TIME),
    record("undercurrent", NEW_TIME),
  ]);
});

test("refuses a second dump while one is active, and starts none", async () => {
  const { runner, run } = cluster({
    jobs: [activeJob("kore-backup-daily-20261212030000")],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow("kore-backup-daily-20261212030000 is active");
  expect(verbs(run)).toEqual(["get jobs"]);
});

test("names a failed job, with its reason and the command that reads its log, rather than a timeout", async () => {
  const { runner } = cluster({
    jobs: [noJobs],
    freshness: [freshnessMap(record("leads"), record("undercurrent"))],
    create: [""],
    job: [jobWith({ type: "Failed", reason: "BackoffLimitExceeded" })],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(
    `the backup job ${JOB} failed: BackoffLimitExceeded. Read its log with kubectl --context ${CONTEXT} logs job/${JOB}`,
  );
});

test("names an unreachable cluster by its context, and starts no job", async () => {
  const { runner, run } = cluster({
    jobs: [new Error("Unable to connect to the server: dial tcp")],
  });
  await expect(
    runOnDemandBackup(repository(), runner, timing()),
  ).rejects.toThrow(`could not read the backup jobs in ${CONTEXT}`);
  expect(verbs(run)).toEqual(["get jobs"]);
});
