import { expect, test } from "vitest";
import { Refusal, runLabel } from "./backup-request.js";
import { startBackupRun } from "./backup-request-job.js";
import {
  cronJobPath,
  cronBody,
  cronJob,
  claimedJob,
  fakeApi,
  json,
  jobName,
  jobsPath,
  namespace,
  requestLabel,
  requestUID,
  requestUIDLabel,
  requestName,
  requestObject,
  template,
} from "./backup-request-job.fixtures.js";

test("creates the Job from the daily CronJob template, with only the --databases value cut to the claimed entry", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  const expected = template();
  const args = (
    expected.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args;
  args[2] = JSON.stringify([
    { namespace: "auth--nonprod", database: "auth-db" },
  ]);
  expect(calls.some((call) => call.method === "POST")).toBe(true);
  expect(claimedJob(calls).spec).toEqual(expected);
});

test("names the Job once per namespace and labels it with the request, so a second request collides", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  expect(calls.some((call) => call.method === "POST")).toBe(true);
  expect(claimedJob(calls).metadata).toEqual({
    name: jobName,
    namespace: "kore-backup",
    labels: {
      [runLabel]: namespace,
      [requestLabel]: requestName,
      [requestUIDLabel]: requestUID,
    },
  });
});

test("returns the uid the API server gave the Job it created, so the request can record it", async () => {
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, { metadata: { uid: "uid-new" } }),
  });

  await expect(startBackupRun(api, requestObject())).resolves.toEqual({
    job: jobName,
    uid: "uid-new",
    created: true,
  });
});

test("refuses a request whose namespace claims no database in the CronJob, and names the fix", async () => {
  const claimless = template();
  (
    claimless.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args[2] = JSON.stringify([
    { namespace: "billing--nonprod", database: "billing-db" },
  ]);
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: json(200, {
      spec: { jobTemplate: { spec: claimless } },
    }),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow(
    `the namespace ${namespace} claims no database`,
  );
  await expect(outcome).rejects.toThrow(
    "add its database to the platform config",
  );
});

test("fails with the platform config named when the CronJob is missing", async () => {
  const { request: api } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "apply the platform config that ships it",
  );
});

test.each([
  ["has no spec.jobTemplate.spec", { spec: {} }],
  [
    "has no containers in its pod template",
    { spec: { jobTemplate: { spec: { template: { spec: {} } } } } },
  ],
  ["has a --databases value that is an empty object", cronBody("{}")],
])(
  "names the CronJob and the platform config when the CronJob body %s",
  async (_case, body) => {
    const { request: api } = fakeApi({
      [`GET ${cronJobPath}`]: json(200, body),
      [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    });

    await expect(startBackupRun(api, requestObject())).rejects.toThrow(
      /the CronJob kore-backup-daily .*apply the platform config that ships it/,
    );
  },
);

test("names the call and the fix when the CronJob body is not JSON", async () => {
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: { status: 200, body: "<html>proxy</html>" },
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "reading the CronJob kore-backup-daily did not return JSON",
  );
});

test("names the fix when the --databases argument is not JSON", async () => {
  const broken = template();
  (
    broken.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args[2] = "not-json";
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: json(200, {
      spec: { jobTemplate: { spec: broken } },
    }),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "--databases argument that is not JSON",
  );
});

test("names the call and the fix when the fixed Job body is not JSON", async () => {
  const { request: api } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: { status: 200, body: "<html>proxy</html>" },
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    `reading the backup job ${jobsPath}/${jobName} did not return JSON`,
  );
});
