import { expect, test } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { serveBackupRequests } from "./backup-request.js";

const requests = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath =
  "/apis/backup.kore.dev/v1alpha1/namespaces/auth--nonprod/backuprequests/auth-backup/status";
const cronJob =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
const jobs = "/apis/batch/v1/namespaces/kore-backup/jobs";

const auth = { namespace: "auth--nonprod", cluster: "auth-db" };
const billing = { namespace: "billing--nonprod", cluster: "billing-db" };
const template = {
  template: {
    spec: {
      containers: [
        {
          name: "backup",
          args: ["--databases", JSON.stringify([auth, billing])],
        },
      ],
    },
  },
};

type Call = { method: string; path: string; body?: unknown };
type Route = (body?: unknown) => ApiResponse;

const json = (status: number, body: unknown): ApiResponse => ({
  status,
  body: JSON.stringify(body),
});
const queue = (...items: unknown[]) => json(200, { items });
const request = (extra: Record<string, unknown> = {}) => ({
  metadata: {
    name: "auth-backup",
    namespace: "auth--nonprod",
    resourceVersion: "7",
  },
  ...extra,
});

function serve(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const defaults: Record<string, Route> = {
    [`GET ${cronJob}`]: () =>
      json(200, { spec: { jobTemplate: { spec: template } } }),
    [`GET ${jobs}`]: () => queue(),
  };
  const api: ApiRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    const route = { ...defaults, ...routes }[`${method} ${path}`];
    if (route !== undefined) {
      return route(body);
    }
    if (method === "PUT" && path.endsWith("/status")) {
      return json(200, {});
    }
    return json(404, { message: `no route for ${method} ${path}` });
  };
  return { outcome: serveBackupRequests({ request: api }), calls };
}

function written(calls: Call[]) {
  const put = calls.find((call) => call.method === "PUT");
  if (put === undefined) {
    throw new Error("no status was written to the request");
  }
  return (put.body as { status: { phase: string; message: string } }).status;
}

test("starts the daily job limited to the database its namespace claims, and records it as started", async () => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request()),
    [`POST ${jobs}`]: () => json(201, {}),
  });

  expect((await outcome).served).toEqual([
    {
      request: "auth--nonprod/auth-backup",
      phase: "Started",
      message:
        "started the backup job kore-backup-daily-request-auth--nonprod-7",
    },
  ]);
  const job = calls.find((call) => call.method === "POST")?.body as {
    metadata: { name: string; labels: Record<string, string> };
    spec: { template: { spec: { containers: { args: string[] }[] } } };
  };
  expect(job.metadata.labels["kore.dev/backup-namespace"]).toBe(
    "auth--nonprod",
  );
  expect(JSON.parse(job.spec.template.spec.containers[0]!.args[1]!)).toEqual([
    auth,
  ]);
});

test.each([
  [
    "a request names a database",
    request({ spec: { postgresDatabase: "b" } }),
    [],
    "postgresDatabase",
  ],
  [
    "its namespace claims no database",
    request({
      metadata: {
        name: "x",
        namespace: "other--nonprod",
        resourceVersion: "1",
      },
    }),
    [],
    "claims no database",
  ],
  [
    "a daily dump is active",
    request(),
    [{ metadata: { name: "kore-backup-daily-1900" }, status: { active: 1 } }],
    "is active",
  ],
  [
    "a backup for its namespace is running",
    request(),
    [
      {
        metadata: {
          name: "kore-backup-daily-request-auth--nonprod-6",
          labels: { "kore.dev/backup-namespace": "auth--nonprod" },
        },
        status: { active: 1 },
      },
    ],
    "kore-backup-daily-request-auth--nonprod-6",
  ],
])(
  "refuses a request when %s, starts nothing, and records the refusal",
  async (_case, item, active, expected) => {
    const { outcome, calls } = serve({
      [`GET ${requests}`]: () => queue(item),
      [`GET ${jobs}`]: () => json(200, { items: active }),
    });

    await outcome;

    expect(calls.some((call) => call.method === "POST")).toBe(false);
    expect(written(calls)).toMatchObject({
      phase: "Refused",
      message: expect.stringContaining(expected),
    });
  },
);

test.each([
  [
    "the CronJob is missing",
    { [`GET ${cronJob}`]: () => json(404, {}) },
    "kore-backup-daily",
  ],
  [
    "the Job cannot be created",
    { [`POST ${jobs}`]: () => json(403, {}) },
    "HTTP 403",
  ],
])("records a failure when %s", async (_case, routes, expected) => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request()),
    ...routes,
  });

  await outcome;

  expect(written(calls)).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining(expected),
  });
});

test("records a failure that says to apply the platform config when the CronJob has no --databases argument", async () => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request()),
    [`GET ${cronJob}`]: () =>
      json(200, {
        spec: {
          jobTemplate: {
            spec: { template: { spec: { containers: [{ args: [] }] } } },
          },
        },
      }),
  });

  await outcome;

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(written(calls)).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("apply the platform config"),
  });
});

test("treats a Job that already exists under the same name as started, so a retried request is not run twice", async () => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request()),
    [`POST ${jobs}`]: () => json(409, {}),
  });

  await outcome;

  expect(written(calls).phase).toBe("Started");
});

test("reports a retried request whose Job is already running as started, and starts nothing", async () => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request()),
    [`GET ${jobs}`]: () =>
      json(200, {
        items: [
          {
            metadata: { name: "kore-backup-daily-request-auth--nonprod-7" },
            status: { active: 1 },
          },
        ],
      }),
  });

  await outcome;

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(written(calls).phase).toBe("Started");
});

test("reports a request whose result could not be recorded, so the operator sees it", async () => {
  const { outcome } = serve({
    [`GET ${requests}`]: () => queue(request()),
    [`PUT ${statusPath}`]: () => json(409, { message: "conflict" }),
  });

  expect((await outcome).served).toEqual([
    {
      request: "auth--nonprod/auth-backup",
      phase: "Unrecorded",
      message: expect.stringContaining("HTTP 409"),
    },
  ]);
});

test("leaves a request that already has a status alone, and serves nothing from an empty queue", async () => {
  const { outcome, calls } = serve({
    [`GET ${requests}`]: () => queue(request({ status: { phase: "Started" } })),
  });

  expect((await outcome).served).toEqual([]);
  expect(calls.map((call) => call.method)).toEqual(["GET"]);
});
