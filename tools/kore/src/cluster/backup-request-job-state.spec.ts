import { expect, test } from "vitest";
import type { ApiRequest } from "./backup-freshness-store.js";
import { Refusal, runLabel, Unchecked } from "./backup-request.js";
import { startBackupRun } from "./backup-request-job.js";
import {
  cronJob,
  cronJobPath,
  fakeApi,
  finished,
  jobFor,
  jobName,
  jobsPath,
  json,
  lostRace,
  namespace,
  requestLabel,
  requestName,
  requestObject,
  template,
} from "./backup-request-job.fixtures.js";

const labelsOfRequest = {
  [runLabel]: namespace,
  [requestLabel]: requestName,
};

function jobRunningTemplate(status: Record<string, unknown>) {
  return json(200, {
    metadata: { name: jobName, uid: "uid-current", labels: labelsOfRequest },
    spec: template(),
    status,
  });
}

test("returns the existing Job when both its labels name this request, so a retry starts no second dump", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: jobRunningTemplate({ succeeded: 1 }),
  });

  await expect(startBackupRun(api, requestObject())).resolves.toBe(jobName);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test("does not treat a Job that carries only the request label as this request's run", async () => {
  const labelled = jobFor(
    requestName,
    { active: 1 },
    {
      [requestLabel]: requestName,
    },
  );
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: labelled,
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("request again once it finishes");
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

test("deletes a Job of another request whose conditions say Complete, before it creates this run", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", finished),
    [`DELETE ${jobsPath}/${jobName}`]: json(200, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  const order = calls.map((call) => call.method);
  expect(order.indexOf("DELETE")).toBeGreaterThan(-1);
  expect(order.indexOf("DELETE")).toBeLessThan(order.indexOf("POST"));
});

test("deletes a finished Job only by its uid, so a Job that replaced it between the read and the delete is not removed", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor(
      "auth-old",
      finished,
      undefined,
      "uid-old",
    ),
    [`DELETE ${jobsPath}/${jobName}`]: json(409, { message: "conflict" }),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow(
    "request again once the pass reads it again",
  );
  const deleted = calls.find((call) => call.method === "DELETE");
  expect(deleted?.body).toMatchObject({
    preconditions: { uid: "uid-old" },
    propagationPolicy: "Background",
  });
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

test("refuses a Job of another request that has no conditions yet, because it is still active", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", {}),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("request again once it finishes");
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test("refuses while another request's Job of the same name is active", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", { active: 1 }),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(Refusal);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

test("returns the name when the create loses to this request's own Job", async () => {
  await expect(
    startBackupRun(
      lostRace(jobRunningTemplate({ active: 1 })),
      requestObject(),
    ),
  ).resolves.toBe(jobName);
});

test("refuses when the create loses to a Job that holds this request's labels but runs another pod", async () => {
  const foreign = template();
  (
    foreign.template as { spec: { serviceAccountName: string } }
  ).spec.serviceAccountName = "default";
  const outcome = startBackupRun(
    lostRace(
      json(200, {
        metadata: { name: jobName, labels: labelsOfRequest },
        spec: foreign,
        status: { active: 1 },
      }),
    ),
    requestObject(),
  );

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("does not declare");
});

test("leaves the request unchecked, not refused, when the create loses to its own Job and the CronJob read fails", async () => {
  const jobReads = [
    json(404, {}),
    json(200, {
      metadata: { name: jobName, labels: labelsOfRequest },
      spec: template(),
      status: { active: 1 },
    }),
  ];
  const cronReads = [cronJob(), json(503, { message: "unavailable" })];
  const api: ApiRequest = async (method, path) => {
    if (method === "GET" && path === `${jobsPath}/${jobName}`) {
      return jobReads.shift()!;
    }
    if (method === "GET" && path === cronJobPath) {
      return cronReads.shift()!;
    }
    return json(409, {});
  };

  await expect(startBackupRun(api, requestObject())).rejects.toBeInstanceOf(
    Unchecked,
  );
});

test("refuses, naming the holder and the fix, when the create loses to another request's Job", async () => {
  const outcome = startBackupRun(
    lostRace(jobFor("auth-old", { active: 1 })),
    requestObject(),
  );

  await expect(outcome).rejects.toThrow(
    "the backup job kore-backup-daily-request-auth--nonprod is held by the request auth-old",
  );
  await expect(outcome).rejects.toThrow("request again once it finishes");
});

test("refuses to delete a finished Job while the request that holds it has no result yet", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor(
      "auth-old",
      finished,
      undefined,
      "uid-old",
    ),
    [`GET /apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/auth-old`]:
      json(200, {
        metadata: { name: "auth-old", namespace },
        status: { phase: "Started" },
      }),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("has no result yet");
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test.each([
  ["no phase at all", undefined],
  ["the phase Started", "Started"],
  ["the phase Refused", "Refused"],
])(
  "refuses to delete a finished Job while its holder has %s, so an unrecorded result is never lost",
  async (_label, phase) => {
    const holder = {
      metadata: { name: "auth-old", namespace },
      ...(phase === undefined ? {} : { status: { phase } }),
    };
    const { request: api, calls } = fakeApi({
      [`GET ${jobsPath}/${jobName}`]: jobFor(
        "auth-old",
        finished,
        undefined,
        "uid-old",
      ),
      [`GET /apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/auth-old`]:
        json(200, holder),
    });

    const outcome = startBackupRun(api, requestObject());

    await expect(outcome).rejects.toThrow(Refusal);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  },
);
