import { expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { Refusal, runLabel } from "./backup-request.js";
import { startBackupRun } from "./backup-request-job.js";

const cronJobPath =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
const jobName = "kore-backup-daily-request-auth--nonprod";
const requestName = "auth-backup";
const namespace = "auth--nonprod";

const databases = JSON.stringify([
  { namespace: "auth--nonprod", database: "auth-db" },
  { namespace: "billing--nonprod", database: "billing-db" },
]);

function template(): Record<string, unknown> {
  return {
    backoffLimit: 0,
    activeDeadlineSeconds: 3600,
    template: {
      spec: {
        restartPolicy: "Never",
        serviceAccountName: "kore-backup",
        securityContext: { runAsNonRoot: true },
        containers: [
          {
            name: "backup",
            image: "ghcr.io/corekraft/kore-backup@sha256:1",
            args: [
              "kore-backup",
              "--databases",
              databases,
              "--password-dir",
              "/secrets/passwords",
            ],
            volumeMounts: [{ name: "passwords", mountPath: "/secrets" }],
          },
        ],
        volumes: [{ name: "passwords", secret: { secretName: "backup-pw" } }],
      },
    },
  };
}

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function fakeApi(responses: Record<string, ApiResponse>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    return responses[key] ?? json(404, { message: "not found" });
  });
  return { request, calls };
}

function requestObject() {
  return {
    metadata: { name: requestName, namespace, resourceVersion: "7" },
  };
}

function cronJob(): ApiResponse {
  return json(200, { spec: { jobTemplate: { spec: template() } } });
}

function claimedJob(calls: { method: string; path: string; body?: unknown }[]) {
  const post = calls.find((call) => call.method === "POST");
  return post?.body as { metadata: unknown; spec: Record<string, unknown> };
}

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
  expect(claimedJob(calls).spec).toEqual(expected);
});

test("names the Job once per namespace and labels it with the request, so a second request collides", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  expect(claimedJob(calls).metadata).toEqual({
    name: jobName,
    namespace: "kore-backup",
    labels: { [runLabel]: namespace, "kore.dev/backup-request": requestName },
  });
});

test("refuses a request whose namespace claims no database in the CronJob, naming the namespace", async () => {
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

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(Refusal);
  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    `the namespace ${namespace} claims no database`,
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

test("returns the existing Job when its request label names this request, so a retry starts no second dump", async () => {
  const own = json(200, {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, "kore.dev/backup-request": requestName },
    },
    status: { succeeded: 1 },
  });
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: own,
  });

  await expect(startBackupRun(api, requestObject())).resolves.toBe(jobName);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test("deletes a finished Job of another request before it creates this run", async () => {
  const other = json(200, {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, "kore.dev/backup-request": "auth-old" },
    },
    status: { succeeded: 1 },
  });
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: other,
    [`DELETE ${jobsPath}/${jobName}`]: json(200, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  const order = calls.map((call) => call.method);
  expect(order.indexOf("DELETE")).toBeGreaterThan(-1);
  expect(order.indexOf("DELETE")).toBeLessThan(order.indexOf("POST"));
});

test("refuses while another request's Job of the same name is active", async () => {
  const active = json(200, {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, "kore.dev/backup-request": "auth-old" },
    },
    status: { active: 1 },
  });
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: active,
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(Refusal);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

function lostRace(winner: ApiResponse): ApiRequest {
  const reads = [json(404, {}), winner];
  return async (method, path) => {
    if (method === "GET" && path === `${jobsPath}/${jobName}`) {
      return reads.shift()!;
    }
    if (method === "GET" && path === cronJobPath) {
      return cronJob();
    }
    return json(409, {});
  };
}

test("returns the name when the create loses to this request's own Job", async () => {
  const own = json(200, {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, "kore.dev/backup-request": requestName },
    },
    status: { active: 1 },
  });
  await expect(startBackupRun(lostRace(own), requestObject())).resolves.toBe(
    jobName,
  );
});

test("refuses, naming the holder, when the create loses to another request's Job", async () => {
  const holder = json(200, {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, "kore.dev/backup-request": "auth-old" },
    },
    status: { active: 1 },
  });
  await expect(
    startBackupRun(lostRace(holder), requestObject()),
  ).rejects.toThrow(
    "the backup job kore-backup-daily-request-auth--nonprod is held by the request auth-old",
  );
});
