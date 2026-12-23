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

function serve(
  items: unknown[],
  active: unknown[] = [],
  put = json(200, {}),
  fixed = json(404, { message: "not found" }),
) {
  const calls: Call[] = [];
  const start = vi.fn(async () => jobName);
  const confirmOwn = async () => {};
  const api: ApiRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "GET" && path === requests) {
      return json(200, { items });
    }
    if (method === "GET" && path === jobs) {
      return json(200, { items: active });
    }
    if (method === "GET" && path === `${jobs}/${jobName}`) {
      return fixed;
    }
    if (method === "PUT" && path === statusPath) {
      return put;
    }
    return json(404, { message: `no route for ${method} ${path}` });
  };
  return {
    outcome: serveBackupRequests({ request: api, start, confirmOwn }),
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

const ownRun = (requestName: string, namespace: string, active: number) => ({
  metadata: {
    name: jobName,
    labels: {
      "kore.dev/backup-request": requestName,
      "kore.dev/backup-namespace": namespace,
    },
  },
  status: { active },
});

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
    "remove those fields, and the watcher backs up the database that its namespace claims",
  ],
  [
    "a request names a namespace",
    request({ spec: { namespace: "billing--nonprod" } }),
    [],
    "sets namespace",
    "remove those fields, and the watcher backs up the database that its namespace claims",
  ],
  [
    "a dump is active",
    request(),
    [{ metadata: { name: "kore-backup-daily-1900" }, status: { active: 1 } }],
    "is active",
    "wait for it to finish, then request again",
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
    "request again once that run finishes",
  ],
])(
  "refuses a request when %s, starts nothing, and records the refusal with its fix",
  async (_case, item, active, expected, fix) => {
    const { outcome, calls, start } = serve([item], active);

    await outcome;

    expect(start).not.toHaveBeenCalled();
    expect(written(calls)).toMatchObject({
      phase: "Refused",
      message: expect.stringContaining(expected),
    });
    expect(written(calls).message).toContain(fix);
  },
);

test("records a retry as started and starts nothing when its own run is already active", async () => {
  const { outcome, calls, start } = serve(
    [request()],
    [ownRun("auth-backup", "auth--nonprod", 1)],
  );

  expect((await outcome).served[0]!.phase).toBe("Started");
  expect(start).not.toHaveBeenCalled();
  expect(written(calls).phase).toBe("Started");
});

test("refuses a second request of the same namespace while the first request's run holds the fixed Job name", async () => {
  const { outcome, start } = serve(
    [request()],
    [ownRun("auth-backup-first", "auth--nonprod", 1)],
  );

  const served = (await outcome).served;
  expect(served[0]!.phase).toBe("Refused");
  expect(served[0]!.message).toContain("request again once that run finishes");
  expect(start).not.toHaveBeenCalled();
});

test("names the request that started the run when a second request of the same namespace is refused", async () => {
  const { outcome, calls } = serve(
    [request()],
    [ownRun("auth-backup-first", "auth--nonprod", 1)],
  );

  await outcome;

  expect(written(calls).message).toContain(
    `started for the request auth-backup-first`,
  );
  expect(written(calls).message).toContain(
    "request again once that run finishes",
  );
});

test("does not treat a run of another namespace that has the same request name as its own", async () => {
  const { outcome, calls, start } = serve(
    [request()],
    [ownRun("auth-backup", "billing--nonprod", 1)],
  );

  await outcome;

  expect(start).not.toHaveBeenCalled();
  expect(written(calls).phase).toBe("Refused");
  expect(written(calls).message).toContain(
    "wait for it to finish, then request again",
  );
});

test("records its own fixed Job as started when the Job already carries its request label", async () => {
  const { outcome, start } = serve(
    [request()],
    [],
    json(200, {}),
    json(200, ownRun("auth-backup", "auth--nonprod", 0)),
  );

  expect((await outcome).served[0]!.phase).toBe("Started");
  expect(start).not.toHaveBeenCalled();
});

test("refuses when the fixed Job is running for another request, without reading its request label as its own", async () => {
  const { outcome, start } = serve(
    [request()],
    [],
    json(200, {}),
    json(200, ownRun("auth-backup-first", "auth--nonprod", 1)),
  );

  const served = (await outcome).served;
  expect(served[0]!.phase).toBe("Refused");
  expect(served[0]!.message).toContain("request again once it finishes");
  expect(start).not.toHaveBeenCalled();
});

test("serves the requests with no status oldest first, then by namespace and name, whatever order they are listed in", async () => {
  const at = (name: string, namespace: string, creationTimestamp: string) => ({
    metadata: {
      name,
      namespace,
      creationTimestamp,
      resourceVersion: "1",
    },
  });
  const { outcome } = serve([
    at("b-backup", "auth--nonprod", "2026-12-18T10:00:00Z"),
    at("a-backup", "billing--nonprod", "2026-12-18T09:00:00Z"),
    at("a-backup", "auth--nonprod", "2026-12-18T09:00:00Z"),
  ]);

  expect((await outcome).served.map((served) => served.request)).toEqual([
    "auth--nonprod/a-backup",
    "billing--nonprod/a-backup",
    "auth--nonprod/b-backup",
  ]);
});

test("refuses to write the status of a request with no resourceVersion, and names the fix", async () => {
  const { outcome, calls, start } = serve([
    { metadata: { name: "auth-backup", namespace: "auth--nonprod" } },
  ]);

  const served = (await outcome).served;

  expect(calls.some((call) => call.method === "PUT")).toBe(false);
  expect(served[0]!.phase).toBe("Unrecorded");
  expect(served[0]!.message).toContain("resourceVersion");
  expect(served[0]!.message).toContain(
    "read the request again, then the next pass serves it",
  );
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

test("leaves a request that already has a status alone, so it is never served twice", async () => {
  const { outcome, calls, start } = serve([
    request({ status: { phase: "Started" } }),
  ]);

  expect((await outcome).served).toEqual([]);
  expect(calls.map((call) => call.method)).toEqual(["GET"]);
  expect(start).not.toHaveBeenCalled();
});

test.each([
  [
    "a fresh Job has no status yet",
    { metadata: { name: "kore-backup-daily-1900" } },
  ],
  [
    "a Job's status has no active count and no finished condition",
    { metadata: { name: "kore-backup-daily-1900" }, status: {} },
  ],
])(
  "refuses a request while a listed Job whose %s, because only a Job whose conditions say Complete or Failed is finished",
  async (_case, job) => {
    const { outcome, calls, start } = serve([request()], [job]);

    await outcome;

    expect(start).not.toHaveBeenCalled();
    expect(written(calls)).toMatchObject({
      phase: "Refused",
      message: expect.stringContaining("is active"),
    });
    expect(written(calls).message).toContain(
      "wait for it to finish, then request again",
    );
  },
);

test.each([
  ["Complete", "Complete"],
  ["Failed", "Failed"],
])(
  "does not refuse a request for a listed Job whose conditions say %s, because it is finished",
  async (_case, type) => {
    const finished = {
      metadata: { name: "kore-backup-daily-1900" },
      status: { conditions: [{ type, status: "True" }] },
    };
    const { outcome, start } = serve([request()], [finished]);

    expect((await outcome).served[0]!.phase).toBe("Started");
    expect(start).toHaveBeenCalledOnce();
  },
);
