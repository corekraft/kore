import { expect, test } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { serveBackupRequests } from "./backup-request.js";

const requestsPath =
  "/api/v1/configmaps?labelSelector=kore.dev%2Fbackup-request%3Dtrue";
const cronJobPath =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
const freshnessPath =
  "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness";
const requestPath = "/api/v1/namespaces/auth--nonprod/configmaps/auth-backup";

const jobTemplateSpec = {
  backoffLimit: 0,
  template: {
    spec: {
      containers: [
        {
          name: "backup",
          args: [
            "--environment",
            "nonprod",
            "--databases",
            JSON.stringify([
              {
                namespace: "auth--nonprod",
                cluster: "auth-db",
                postgresDatabase: "auth",
                host: "auth-db-rw",
                user: "backup",
              },
            ]),
          ],
        },
      ],
    },
  },
};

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

function record(time: string) {
  return JSON.stringify({
    database: "auth-db",
    manifestDigest: "sha256:1",
    sizeBytes: 10,
    time,
  });
}

interface Clock {
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

function clockAt(start: string): Clock & { advance: (ms: number) => void } {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    sleep: async (ms) => {
      current += ms;
    },
    advance: (ms) => {
      current += ms;
    },
  };
}

type Route = (method: string, path: string, body?: unknown) => ApiResponse;

function fakeApi(routes: Record<string, Route>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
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

function sequence(...responses: ApiResponse[]): Route {
  let index = 0;
  return () => responses[Math.min(index++, responses.length - 1)]!;
}

function statusWritten(
  calls: { method: string; path: string; body?: unknown }[],
) {
  const put = calls.find(
    (call) => call.method === "PUT" && call.path === requestPath,
  );
  if (put === undefined) {
    return undefined;
  }
  return (put.body as { data: { status: string; message?: string } }).data;
}

const emptyJobs = json(200, { items: [] });
const noRequests = json(200, { items: [] });

test("runs the daily job from its CronJob template and records success once each backed-up cluster has a new manifest", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${cronJobPath}`]: () =>
      json(200, { spec: { jobTemplate: { spec: jobTemplateSpec } } }),
    [`GET ${jobsPath}`]: () => emptyJobs,
    [`POST ${jobsPath}`]: () => json(201, {}),
    [`GET ${jobsPath}/kore-backup-daily-request-auth-backup-20261218100000`]:
      sequence(
        json(200, { status: { active: 1 } }),
        json(200, { status: { succeeded: 1 } }),
      ),
    [`GET ${freshnessPath}`]: sequence(
      json(200, { data: { "auth-db": record("2026-12-18T09:00:00Z") } }),
      json(200, { data: { "auth-db": record("2026-12-18T10:00:30Z") } }),
    ),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  const outcome = await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 60_000,
    pollMs: 1_000,
  });

  expect(outcome.served).toEqual([
    { request: "auth--nonprod/auth-backup", status: "succeeded" },
  ]);
  const started = calls.find(
    (call) => call.method === "POST" && call.path === jobsPath,
  );
  expect(started?.body).toMatchObject({
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: { namespace: "kore-backup" },
    spec: jobTemplateSpec,
  });
  const startedBody = started?.body as { metadata: { name: string } };
  expect(startedBody.metadata.name).toMatch(/^kore-backup-daily-request-/);
  expect(statusWritten(calls)).toEqual({
    status: "succeeded",
    message: expect.any(String),
  });
});

test("refuses to start while a daily dump is active, and records the refusal in the request", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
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

  await serveBackupRequests({ request: api, ...clock, waitMs: 1, pollMs: 1 });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(statusWritten(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("is active"),
  });
});

test("records a failure when the started Job fails", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${cronJobPath}`]: () =>
      json(200, { spec: { jobTemplate: { spec: jobTemplateSpec } } }),
    [`GET ${jobsPath}`]: () => emptyJobs,
    [`POST ${jobsPath}`]: () => json(201, {}),
    [`GET ${jobsPath}/kore-backup-daily-request-auth-backup-20261218100000`]:
      () =>
        json(200, {
          status: {
            failed: 1,
            conditions: [{ type: "Failed", reason: "BackoffLimitExceeded" }],
          },
        }),
    [`GET ${freshnessPath}`]: () => json(200, { data: {} }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 60_000,
    pollMs: 1_000,
  });

  expect(statusWritten(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("BackoffLimitExceeded"),
  });
});

test("records a failure when the Job completes without a new manifest for a backed-up cluster", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${cronJobPath}`]: () =>
      json(200, { spec: { jobTemplate: { spec: jobTemplateSpec } } }),
    [`GET ${jobsPath}`]: () => emptyJobs,
    [`POST ${jobsPath}`]: () => json(201, {}),
    [`GET ${jobsPath}/kore-backup-daily-request-auth-backup-20261218100000`]:
      () => json(200, { status: { succeeded: 1 } }),
    [`GET ${freshnessPath}`]: () =>
      json(200, { data: { "auth-db": record("2026-12-18T09:00:00Z") } }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 60_000,
    pollMs: 1_000,
  });

  expect(statusWritten(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("auth-db"),
  });
});

test("records a failure at the wait deadline when no new manifest arrives", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request()] }),
    [`GET ${cronJobPath}`]: () =>
      json(200, { spec: { jobTemplate: { spec: jobTemplateSpec } } }),
    [`GET ${jobsPath}`]: () => emptyJobs,
    [`POST ${jobsPath}`]: () => json(201, {}),
    [`GET ${jobsPath}/kore-backup-daily-request-auth-backup-20261218100000`]:
      () => json(200, { status: { active: 1 } }),
    [`GET ${freshnessPath}`]: () => json(200, { data: {} }),
    [`PUT ${requestPath}`]: () => json(200, {}),
  });

  await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 5_000,
    pollMs: 1_000,
  });

  expect(statusWritten(calls)).toMatchObject({
    status: "failed",
    message: expect.stringContaining("within the 5-second wait"),
  });
});

test("leaves a request that already has a status alone, so a served request is never run twice", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => json(200, { items: [request("succeeded")] }),
  });

  const outcome = await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 1,
    pollMs: 1,
  });

  expect(outcome.served).toEqual([]);
  expect(calls.map((call) => call.method)).toEqual(["GET"]);
});

test("serves nothing and writes nothing when no request is pending", async () => {
  const clock = clockAt("2026-12-18T10:00:00Z");
  const { api, calls } = fakeApi({
    [`GET ${requestsPath}`]: () => noRequests,
  });

  const outcome = await serveBackupRequests({
    request: api,
    ...clock,
    waitMs: 1,
    pollMs: 1,
  });

  expect(outcome.served).toEqual([]);
  expect(calls).toHaveLength(1);
});
