import { expect, test } from "vitest";
import {
  fakeApi,
  json,
  jobName,
  jobsPath,
  namespace,
  requestName,
} from "./backup-request-job.fixtures.js";
import { recordRequestResults } from "./backup-request-result.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;
const jobPath = `${jobsPath}/${jobName}`;
const now = () => new Date("2026-12-18T10:20:00Z");

function started(name = requestName, phase = "Started") {
  return {
    metadata: {
      name,
      namespace,
      resourceVersion: "5",
      creationTimestamp: "2026-12-18T10:00:00Z",
    },
    status: { phase },
  };
}

function scenario(
  items: unknown[],
  overrides: Record<string, ReturnType<typeof json>> = {},
) {
  return fakeApi({
    [`GET ${listPath}`]: json(200, { items }),
    [`GET ${jobPath}`]: json(404, {}),
    [`PUT ${statusPath}`]: json(200, {}),
    ...overrides,
  });
}

test("writes the verdict onto a Started request, with the resourceVersion it read", async () => {
  const { request, calls } = scenario([started()]);

  await recordRequestResults({ request, now });

  const writes = calls.filter((call) => call.method === "PUT");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    path: statusPath,
    body: {
      metadata: { resourceVersion: "5" },
      status: {
        phase: "Failed",
        message: expect.stringContaining("result is unknown"),
      },
    },
  });
});

test("changes nothing when the status write gets a 409, and serves nothing", async () => {
  const { request, calls } = scenario([started()], {
    [`PUT ${statusPath}`]: json(409, { message: "conflict" }),
  });

  const served = await recordRequestResults({ request, now });

  expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
  expect(served).toEqual([]);
});

test("reads the Job only for requests whose phase is Started", async () => {
  const { request, calls } = scenario([
    started("auth-done", "Succeeded"),
    started(),
  ]);

  await recordRequestResults({ request, now });

  expect(calls.filter((call) => call.path === jobPath)).toHaveLength(1);
});
