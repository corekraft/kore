import { expect, test } from "vitest";
import {
  fakeApi,
  json,
  jobName,
  jobsPath,
  namespace,
  requestLabel,
  requestName,
} from "./backup-request-job.fixtures.js";
import { recordRequestResults } from "./backup-request-result.js";
import type { ApiResponse } from "./backup-freshness-store.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;
const freshnessPath =
  "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness";
const created = "2026-12-18T10:00:00Z";
const completed = "2026-12-18T10:10:00Z";
const databases = JSON.stringify([
  { namespace, cluster: "auth-pg", postgresDatabase: "auth-db" },
]);

function startedRequest(name = requestName, phase = "Started") {
  return {
    metadata: {
      name,
      namespace,
      resourceVersion: "5",
      creationTimestamp: created,
    },
    status: { phase },
  };
}

function jobBody(
  status: Record<string, unknown>,
  holder = requestName,
): ApiResponse {
  return json(200, {
    metadata: {
      name: jobName,
      uid: "uid-run",
      creationTimestamp: created,
      labels: { [requestLabel]: holder },
    },
    spec: {
      template: {
        spec: {
          containers: [{ args: ["kore-backup", "--databases", databases] }],
        },
      },
    },
    status,
  });
}

function freshnessBody(time: string): ApiResponse {
  return json(200, {
    data: { "auth-pg": JSON.stringify({ database: "auth-pg", time }) },
  });
}

function listed(...items: unknown[]): ApiResponse {
  return json(200, { items });
}

function statusWrites(
  calls: { method: string; path: string; body?: unknown }[],
) {
  return calls.filter(
    (call) => call.method === "PUT" && call.path === statusPath,
  );
}

function writtenStatus(
  calls: { method: string; path: string; body?: unknown }[],
) {
  expect(statusWrites(calls)).toHaveLength(1);
  const [write] = statusWrites(calls);
  return write!.body as {
    metadata: { resourceVersion: string };
    status: { phase: string; message: string };
  };
}

const completeNow = () => new Date("2026-12-18T10:20:00Z");

test("marks a Started request Failed with the result unknown when its Job is missing", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("result is unknown"),
  });
});

test("marks a Started request Failed with the result unknown when the Job's request label names another request", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({}, "auth-old"),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("auth-old"),
  });
});

test("marks a Started request Failed with the Job's reason when the Job's condition is Failed", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [
        { type: "Failed", status: "True", reason: "BackoffLimitExceeded" },
      ],
    }),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("BackoffLimitExceeded"),
  });
});

test("marks a Started request Succeeded, with the resourceVersion it read, when the Job completes and a newer freshness record exists", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [{ type: "Complete", status: "True" }],
      completionTime: completed,
    }),
    [`GET ${freshnessPath}`]: freshnessBody("2026-12-18T10:05:00Z"),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(writtenStatus(calls)).toMatchObject({
    metadata: { resourceVersion: "5" },
    status: { phase: "Succeeded" },
  });
});

test("marks a Started request Failed with no manifest when the Job completes and no new record appears 1800 seconds later", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [{ type: "Complete", status: "True" }],
      completionTime: completed,
    }),
    [`GET ${freshnessPath}`]: freshnessBody("2026-12-18T09:00:00Z"),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({
    request,
    now: () => new Date("2026-12-18T10:40:01Z"),
  });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("no manifest"),
  });
});

test("leaves a Started request Started while its Job runs and writes nothing", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({ active: 1 }),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(statusWrites(calls)).toEqual([]);
});

test("leaves a Started request Started while a completed Job waits within 1800 seconds for its record", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [{ type: "Complete", status: "True" }],
      completionTime: completed,
    }),
    [`GET ${freshnessPath}`]: json(404, {}),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await recordRequestResults({
    request,
    now: () => new Date("2026-12-18T10:39:59Z"),
  });

  expect(statusWrites(calls)).toEqual([]);
});

test("changes nothing when the status write gets a 409, so the next pass reads again", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(startedRequest()),
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [{ type: "Failed", status: "True", reason: "Evicted" }],
    }),
    [`PUT ${statusPath}`]: json(409, { message: "conflict" }),
  });

  const served = await recordRequestResults({ request, now: completeNow });

  expect(statusWrites(calls)).toHaveLength(1);
  expect(served).toEqual([]);
});

test("reads only the requests whose phase is Started", async () => {
  const { request, calls } = fakeApi({
    [`GET ${listPath}`]: listed(
      startedRequest("auth-done", "Succeeded"),
      startedRequest(),
    ),
    [`GET ${jobsPath}/${jobName}`]: jobBody({ active: 1 }),
  });

  await recordRequestResults({ request, now: completeNow });

  expect(calls.filter((call) => call.path.startsWith(jobsPath))).toHaveLength(
    1,
  );
});
