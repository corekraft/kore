import { expect, test } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { serveBackupRequests } from "./backup-request.js";

const requestsPath =
  "/api/v1/configmaps?labelSelector=kore.dev%2Fbackup-request%3Dtrue";
const cronJobPath =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
const requestPath = "/api/v1/namespaces/auth--nonprod/configmaps/auth-backup";
const jobName = "kore-backup-daily-request-auth-backup-20261218100000";

const jobSpec = {
  backoffLimit: 0,
  template: {
    spec: {
      containers: [
        {
          name: "backup",
          args: ["--environment", "nonprod", "--databases", "[]"],
        },
      ],
    },
  },
};

type Route = (method: string, path: string, body?: unknown) => ApiResponse;
type Call = { method: string; path: string; body?: unknown };

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function request(status?: string) {
  return {
    metadata: {
      name: "auth-backup",
      namespace: "auth--nonprod",
      resourceVersion: "7",
      labels: { "kore.dev/backup-request": "true" },
    },
    data: status === undefined ? {} : { status },
  };
}

function fakeApi(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const api: ApiRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    const route = routes[`${method} ${path}`];
    if (route === undefined) {
      return json(404, { message: `no route for ${method} ${path}` });
    }
    return route(method, path, body);
  };
  return { api, calls };
}

function recordedStatus(calls: Call[]): { status: string; message: string } {
  const put = calls.find(
    (call) => call.method === "PUT" && call.path === requestPath,
  );
  if (put === undefined) {
    throw new Error("no status was written to the request");
  }
  return (put.body as { data: { status: string; message: string } }).data;
}

const now = () => new Date("2026-12-18T10:00:00Z");
const noActiveJobs = () => json(200, { items: [] });
const cronJob = () => json(200, { spec: { jobTemplate: { spec: jobSpec } } });

test("starts the daily job from the CronJob's own template and records it as started", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${jobsPath}`]: noActiveJobs,
    [`GET ${cronJobPath}`]: cronJob,
    [`POST ${jobsPath}`]: () => json(201, {}),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  const outcome = await serveBackupRequests({ request: api, now });

  expect(outcome.served).toEqual([
    { request: "auth--nonprod/auth-backup", status: "started" },
  ]);
  const started = calls.find(
    (call) => call.method === "POST" && call.path === jobsPath,
  );
  expect(started?.body).toMatchObject({
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: { name: jobName, namespace: "kore-backup" },
    spec: jobSpec,
  });
  expect(recordedStatus(calls).status).toBe("started");
  expect(recordedStatus(calls).message).toContain(jobName);
});

test("refuses to start while a daily dump is active, starts nothing, and records the refusal", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${jobsPath}`]: () =>
      json(200, {
        items: [
          {
            metadata: { name: "kore-backup-daily-1900" },
            status: { active: 1 },
          },
        ],
      }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({ request: api, now });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(recordedStatus(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("is active"),
  });
});

test("records a failure that names the CronJob when it is missing", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${jobsPath}`]: noActiveJobs,
    [`GET ${cronJobPath}`]: () => json(404, { message: "not found" }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({ request: api, now });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(recordedStatus(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("kore-backup-daily"),
  });
});

test("records a failure when the Job cannot be created", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${jobsPath}`]: noActiveJobs,
    [`GET ${cronJobPath}`]: cronJob,
    [`POST ${jobsPath}`]: () => json(403, { message: "forbidden" }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({ request: api, now });

  expect(recordedStatus(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("HTTP 403"),
  });
});

test("leaves a request that already has a status alone, so it is never started twice", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request("started")] }),
  });

  const outcome = await serveBackupRequests({ request: api, now });

  expect(outcome.served).toEqual([]);
  expect(calls.map((call) => call.method)).toEqual(["GET"]);
});

test("serves nothing and writes nothing when no request is pending", async () => {
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [] }),
  });

  const outcome = await serveBackupRequests({ request: api, now });

  expect(outcome.served).toEqual([]);
  expect(calls).toHaveLength(1);
});
