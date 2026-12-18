import { expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { serveBackupRequests } from "./backup-request.js";

const requests = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const jobs = "/apis/batch/v1/namespaces/kore-backup/jobs";
const statusPath =
  "/apis/backup.kore.dev/v1alpha1/namespaces/auth--nonprod/backuprequests/auth-backup/status";
const jobName = "kore-backup-daily-request-auth--nonprod";

type Call = { method: string; path: string; body?: unknown };

const json = (status: number, body: unknown): ApiResponse => ({
  status,
  body: JSON.stringify(body),
});
const request = (extra: Record<string, unknown> = {}) => ({
  metadata: {
    name: "auth-backup",
    namespace: "auth--nonprod",
    resourceVersion: "7",
  },
  ...extra,
});

function serve(items: unknown[], active: unknown[] = [], put = json(200, {})) {
  const calls: Call[] = [];
  const start = vi.fn(async () => jobName);
  const api: ApiRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "GET" && path === requests) {
      return json(200, { items });
    }
    if (method === "GET" && path === jobs) {
      return json(200, { items: active });
    }
    if (method === "PUT" && path === statusPath) {
      return put;
    }
    return json(404, { message: `no route for ${method} ${path}` });
  };
  return {
    outcome: serveBackupRequests({ request: api, start }),
    calls,
    start,
  };
}

function written(calls: Call[]) {
  const put = calls.find((call) => call.method === "PUT");
  if (put === undefined) {
    throw new Error("no status was written to the request");
  }
  return (put.body as { status: { phase: string; message: string } }).status;
}

test("starts a run for a request that passes the checks, and records it as started", async () => {
  const { outcome, calls, start } = serve([request()]);

  expect((await outcome).served).toEqual([
    {
      request: "auth--nonprod/auth-backup",
      phase: "Started",
      message: `started the backup job ${jobName}`,
    },
  ]);
  expect(start).toHaveBeenCalledOnce();
  expect(written(calls).phase).toBe("Started");
});

test.each([
  [
    "a request names a database",
    request({ spec: { postgresDatabase: "billing" } }),
    [],
    "postgresDatabase",
  ],
  [
    "a dump is active",
    request(),
    [{ metadata: { name: "kore-backup-daily-1900" }, status: { active: 1 } }],
    "is active",
  ],
  [
    "another run for its namespace is active",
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
    const { outcome, calls, start } = serve([item], active);

    await outcome;

    expect(start).not.toHaveBeenCalled();
    expect(written(calls)).toMatchObject({
      phase: "Refused",
      message: expect.stringContaining(expected),
    });
  },
);

test("lets a retried request reach the start when its own run is already active", async () => {
  const own = [
    {
      metadata: {
        name: jobName,
        labels: {
          "kore.dev/backup-request": "auth-backup",
          "kore.dev/backup-namespace": "auth--nonprod",
        },
      },
      status: { active: 1 },
    },
  ];
  const { outcome, start } = serve([request()], own);

  expect((await outcome).served[0]!.phase).toBe("Started");
  expect(start).toHaveBeenCalledOnce();
});

test("refuses a second request of the same namespace while the first request's run holds the fixed Job name", async () => {
  const first = [
    {
      metadata: {
        name: jobName,
        labels: {
          "kore.dev/backup-request": "auth-backup-first",
          "kore.dev/backup-namespace": "auth--nonprod",
        },
      },
      status: { active: 1 },
    },
  ];
  const { outcome, start } = serve([request()], first);

  expect((await outcome).served[0]!.phase).toBe("Refused");
  expect(start).not.toHaveBeenCalled();
});

test("records a failure when the start throws an error that is not a refusal", async () => {
  const { outcome, calls, start } = serve([request()]);
  start.mockRejectedValueOnce(new Error("the CronJob is missing"));

  await outcome;

  expect(written(calls)).toMatchObject({
    phase: "Failed",
    message: "the CronJob is missing",
  });
});

test("reports a request whose result could not be recorded, so the operator sees it", async () => {
  const { outcome } = serve(
    [request()],
    [],
    json(409, { message: "conflict" }),
  );

  expect((await outcome).served).toEqual([
    {
      request: "auth--nonprod/auth-backup",
      phase: "Unrecorded",
      message: expect.stringContaining("HTTP 409"),
    },
  ]);
});

test("lets a failed listing of the Jobs propagate with no status written, so the next pass retries the request", async () => {
  const calls: Call[] = [];
  const api: ApiRequest = async (method, path) => {
    calls.push({ method, path });
    if (path === requests) {
      return json(200, { items: [request()] });
    }
    return json(503, { message: "unavailable" });
  };

  await expect(
    serveBackupRequests({ request: api, start: vi.fn(async () => jobName) }),
  ).rejects.toThrow("HTTP 503");
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});

test("leaves a request that already has a status alone, so it is never served twice", async () => {
  const { outcome, calls, start } = serve([
    request({ status: { phase: "Started" } }),
  ]);

  expect((await outcome).served).toEqual([]);
  expect(calls.map((call) => call.method)).toEqual(["GET"]);
  expect(start).not.toHaveBeenCalled();
});
