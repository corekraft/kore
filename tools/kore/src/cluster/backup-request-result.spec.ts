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

test("sends no status write for a request with no resourceVersion, and says to read it again", async () => {
  const unversioned = {
    metadata: { name: requestName, namespace },
    status: { phase: "Started" },
  };
  const { request, calls } = scenario([unversioned]);

  const served = await recordRequestResults({ request, now });

  expect(calls.filter((call) => call.method === "PUT")).toEqual([]);
  expect(served).toEqual([
    expect.objectContaining({
      phase: "Unrecorded",
      message: expect.stringContaining("read the request again"),
    }),
  ]);
});

test("records the next request's result when reading one request's Job fails", async () => {
  const billingStatusPath =
    "/apis/backup.kore.dev/v1alpha1/namespaces/billing--nonprod/backuprequests/billing-backup/status";
  const billing = {
    metadata: {
      name: "billing-backup",
      namespace: "billing--nonprod",
      resourceVersion: "7",
      creationTimestamp: "2026-12-18T10:00:00Z",
    },
    status: { phase: "Started" },
  };
  const { request, calls } = scenario([started(), billing], {
    [`GET ${jobPath}`]: json(500, { message: "unavailable" }),
    [`PUT ${billingStatusPath}`]: json(200, {}),
  });

  const served = await recordRequestResults({ request, now });

  expect(
    calls.filter(
      (call) => call.method === "PUT" && call.path === billingStatusPath,
    ),
  ).toHaveLength(1);
  expect(served).toEqual([
    expect.objectContaining({
      request: `${namespace}/${requestName}`,
      phase: "Unrecorded",
      message: expect.stringContaining("was not recorded"),
    }),
    expect.objectContaining({
      request: "billing--nonprod/billing-backup",
      phase: "Failed",
    }),
  ]);
});
