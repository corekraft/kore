import { expect, test } from "vitest";
import { jobName } from "../../platform/openbao-snapshot-job-support.js";

const cronJob = "made-up-daily-cronjob";
const otherCronJob = "made-up-other-cronjob";

interface Job {
  name: string;
  ownerCronJob?: string;
}

interface DailyJobManifest {
  snapshotJob?: string;
  cronJob: string;
  jobs: Job[];
}

function createDailyJobStub(
  snapshotJob: string | undefined = jobName,
  jobs: Job[] = [{ name: jobName, ownerCronJob: cronJob }],
): DailyJobManifest {
  return { snapshotJob, cronJob, jobs };
}

function named(names: string[]): string {
  return names.length === 0
    ? "none"
    : names.map((name) => `\`${name}\``).join(", ");
}

function snapshotJobViolations(manifest: DailyJobManifest): string[] {
  const owned = manifest.jobs
    .filter((job) => job.ownerCronJob === manifest.cronJob)
    .map((job) => job.name);
  if (manifest.snapshotJob === undefined) {
    return [
      `The daily-job manifest names no snapshotJob. Write the name of a Job that the CronJob \`${manifest.cronJob}\` owns into snapshotJob. The Jobs it owns are ${named(owned)}.`,
    ];
  }
  const job = manifest.jobs.find((entry) => entry.name === manifest.snapshotJob);
  if (job === undefined) {
    return [
      `snapshotJob names \`${manifest.snapshotJob}\`, which is no Job that exists. Set snapshotJob to a Job that the CronJob \`${manifest.cronJob}\` owns: ${named(owned)}.`,
    ];
  }
  if (job.ownerCronJob !== manifest.cronJob) {
    return [
      `snapshotJob names \`${manifest.snapshotJob}\`, which the CronJob \`${manifest.cronJob}\` does not own. Set snapshotJob to a Job that the CronJob owns: ${named(owned)}.`,
    ];
  }
  return [];
}

test("a daily-job manifest carries in snapshotJob the name of a Job that the CronJob owns", () => {
  expect(snapshotJobViolations(createDailyJobStub())).toEqual([]);
});

test("the check refuses a snapshotJob name that matches no Job that exists", () => {
  expect(
    snapshotJobViolations(createDailyJobStub("made-up-snapshot-job")),
  ).toEqual([
    `snapshotJob names \`made-up-snapshot-job\`, which is no Job that exists. Set snapshotJob to a Job that the CronJob \`${cronJob}\` owns: \`${jobName}\`.`,
  ]);
});

test("the check refuses a snapshotJob name that matches a Job the CronJob does not own", () => {
  expect(
    snapshotJobViolations(
      createDailyJobStub(jobName, [{ name: jobName, ownerCronJob: otherCronJob }]),
    ),
  ).toEqual([
    `snapshotJob names \`${jobName}\`, which the CronJob \`${cronJob}\` does not own. Set snapshotJob to a Job that the CronJob owns: none.`,
  ]);
});

test("the check refuses a daily-job manifest that names no snapshotJob", () => {
  expect(
    snapshotJobViolations({ ...createDailyJobStub(), snapshotJob: undefined }),
  ).toEqual([
    `The daily-job manifest names no snapshotJob. Write the name of a Job that the CronJob \`${cronJob}\` owns into snapshotJob. The Jobs it owns are \`${jobName}\`.`,
  ]);
});
