import { expect, test } from "vitest";
import type { ApiResponse } from "./backup-freshness-store.js";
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

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;
const freshnessPath =
  "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness";
const created = "2026-12-18T10:00:00Z";
const completed = "2026-12-18T10:10:00Z";
const databases = JSON.stringify([
  { namespace, cluster: "auth-pg", postgresDatabase: "auth-db" },
]);
const now = () => new Date("2026-12-18T10:20:00Z");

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

const complete = {
  conditions: [{ type: "Complete", status: "True" }],
  completionTime: completed,
};

function scenario(overrides: Record<string, ApiResponse> = {}) {
  return fakeApi({
    [`GET ${listPath}`]: json(200, { items: [startedRequest()] }),
    [`GET ${jobsPath}/${jobName}`]: jobBody({}),
    [`PUT ${statusPath}`]: json(200, {}),
    ...overrides,
  });
}

function writes(calls: { method: string; path: string; body?: unknown }[]) {
  return calls.filter(
    (call) => call.method === "PUT" && call.path === statusPath,
  );
}

function writtenStatus(
  calls: { method: string; path: string; body?: unknown }[],
) {
  expect(writes(calls)).toHaveLength(1);
  return writes(calls)[0]!.body as {
    metadata: { resourceVersion: string };
    status: { phase: string; message: string };
  };
}

test("marks a Started request Failed with the result unknown when its Job is missing", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await recordRequestResults({ request, now });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("result is unknown"),
  });
});

test("marks a Started request Failed with the result unknown when the Job's request label names another request", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody({}, "auth-old"),
  });

  await recordRequestResults({ request, now });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("auth-old"),
  });
});

test("marks a Started request Failed with the Job's reason when the Job's condition is Failed", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [
        { type: "Failed", status: "True", reason: "BackoffLimitExceeded" },
      ],
    }),
  });

  await recordRequestResults({ request, now });

  expect(writtenStatus(calls).status).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("BackoffLimitExceeded"),
  });
});

test("marks a Started request Succeeded, with the resourceVersion it read, when the Job completes and a newer freshness record exists", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody(complete),
    [`GET ${freshnessPath}`]: json(200, {
      data: { "auth-pg": JSON.stringify({ time: "2026-12-18T10:05:00Z" }) },
    }),
  });

  await recordRequestResults({ request, now });

  expect(writtenStatus(calls)).toMatchObject({
    metadata: { resourceVersion: "5" },
    status: { phase: "Succeeded" },
  });
});

test("marks a Started request Failed with no manifest when the Job completes and no new record appears 1800 seconds later", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody(complete),
    [`GET ${freshnessPath}`]: json(404, {}),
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
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody({ active: 1 }),
  });

  await recordRequestResults({ request, now });

  expect(writes(calls)).toEqual([]);
});

test("leaves a Started request Started while a completed Job waits within 1800 seconds for its record", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody(complete),
    [`GET ${freshnessPath}`]: json(404, {}),
  });

  await recordRequestResults({
    request,
    now: () => new Date("2026-12-18T10:39:59Z"),
  });

  expect(writes(calls)).toEqual([]);
});

test("changes nothing when the status write gets a 409, so the next pass reads again", async () => {
  const { request, calls } = scenario({
    [`GET ${jobsPath}/${jobName}`]: jobBody({
      conditions: [{ type: "Failed", status: "True", reason: "Evicted" }],
    }),
    [`PUT ${statusPath}`]: json(409, { message: "conflict" }),
  });

  const served = await recordRequestResults({ request, now });

  expect(writes(calls)).toHaveLength(1);
  expect(served).toEqual([]);
});

test("reads only the requests whose phase is Started", async () => {
  const { request, calls } = scenario({
    [`GET ${listPath}`]: json(200, {
      items: [startedRequest("auth-done", "Succeeded"), startedRequest()],
    }),
  });

  await recordRequestResults({ request, now });

  expect(calls.filter((call) => call.path.startsWith(jobsPath))).toHaveLength(
    1,
  );
});
