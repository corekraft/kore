import { expect, test } from "vitest";
import { startBackupRun } from "./backup-request-job.js";
import {
  claimedJob,
  cronJobPath,
  databases,
  fakeApi,
  jobName,
  jobsPath,
  json,
  pinnedImage,
  requestObject,
} from "./backup-request-job.fixtures.js";

const dailyCronJob = "kore-backup-daily";
const unpinnedImage = "ghcr.io/corekraft/kore-backup:latest";

interface Container {
  name: string;
  image: string;
  args?: string[];
}

interface Pod {
  serviceAccountName?: string | undefined;
  containers: Container[];
  initContainers?: Container[];
}

function backupContainer(image: string): Container {
  return {
    name: "backup",
    image,
    args: ["kore-backup", "--databases", databases],
  };
}

function fixedPod(): Pod {
  return {
    serviceAccountName: "kore-backup",
    initContainers: [{ name: "prepare", image: pinnedImage }],
    containers: [backupContainer(pinnedImage)],
  };
}

function cronWithPod(pod: Partial<Pod>) {
  return json(200, {
    spec: { jobTemplate: { spec: { template: { spec: pod } } } },
  });
}

function apiWithCron(pod: Partial<Pod>) {
  return fakeApi({
    [`GET ${cronJobPath}`]: cronWithPod(pod),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });
}

test("keeps the serviceAccountName and the images of the containers and init containers in the Job", async () => {
  const { request: api, calls } = apiWithCron(fixedPod());

  await startBackupRun(api, requestObject());

  const pod = (claimedJob(calls).spec.template as { spec: Pod }).spec;
  expect(pod.serviceAccountName).toBe("kore-backup");
  expect(pod.containers.map((container) => container.image)).toEqual([
    pinnedImage,
  ]);
  expect(pod.initContainers?.map((container) => container.image)).toEqual([
    pinnedImage,
  ]);
});

const serviceAccountCases: [string, Partial<Pod>][] = [
  ["has no serviceAccountName", { serviceAccountName: undefined }],
  ["has an empty serviceAccountName", { serviceAccountName: "" }],
];

test.each(serviceAccountCases)(
  "refuses a CronJob template that %s, names the field and the CronJob, and posts no Job",
  async (_case, override) => {
    const { request: api, calls } = apiWithCron({ ...fixedPod(), ...override });

    const outcome = startBackupRun(api, requestObject());

    await expect(outcome).rejects.toThrow(
      `the CronJob ${dailyCronJob} has no serviceAccountName in its pod template`,
    );
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  },
);

const loose = { name: "loose", image: unpinnedImage };

const imageCases: [string, Partial<Pod>][] = [
  ["containers", { containers: [backupContainer(pinnedImage), loose] }],
  ["initContainers", { initContainers: [loose] }],
];

test.each(imageCases)(
  "refuses a CronJob template whose %s hold an image with no digest, names the image and the CronJob, and posts no Job",
  async (field, override) => {
    const { request: api, calls } = apiWithCron({ ...fixedPod(), ...override });

    const outcome = startBackupRun(api, requestObject());

    await expect(outcome).rejects.toThrow(
      `the CronJob ${dailyCronJob} has the image ${unpinnedImage} in its ${field} with no digest`,
    );
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  },
);

test("refuses an image that names a digest too short to pin it", async () => {
  const short = "ghcr.io/corekraft/kore-backup@sha256:1";
  const { request: api } = apiWithCron({
    ...fixedPod(),
    initContainers: [{ name: "prepare", image: short }],
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    `${short} in its initContainers with no digest`,
  );
});
