import { expect, test, vi } from "vitest";
import type { ApiResponse } from "./backup-freshness-store.js";
import { startBackupRun } from "./backup-request-job.js";
import {
  fakeApi,
  finished,
  json,
  jobName,
  jobsPath,
  namespace,
  requestLabel,
  requestUID,
  requestUIDLabel,
  requestName,
} from "./backup-request-job.fixtures.js";
import { watchBackupRequests } from "./backup-request-watch.js";
import { type BackupRequestObject, runLabel } from "./backup-request.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;

const pending: BackupRequestObject = {
  metadata: {
    name: requestName,
    namespace,
    resourceVersion: "3",
    uid: requestUID,
    creationTimestamp: "2026-12-18T10:00:00Z",
  },
};

function ownJob(status: Record<string, unknown>) {
  return {
    metadata: {
      name: jobName,
      uid: "uid-current",
      labels: {
        [runLabel]: namespace,
        [requestLabel]: requestName,
        [requestUIDLabel]: requestUID,
      },
    },
    status,
  };
}

async function passOver(routes: Record<string, ApiResponse>) {
  const controller = new AbortController();
  const pause = vi.fn(async () => controller.abort());
  const { request, calls } = fakeApi(routes);

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });
  return calls;
}

test("writes no status and deletes nothing for an own run that no status records while it is active, so the next pass checks it again", async () => {
  const active = ownJob({ active: 1 });
  const calls = await passOver({
    [`GET ${jobsPath}`]: json(200, { items: [active] }),
    [`GET ${listPath}`]: json(200, { items: [pending] }),
    [`GET ${jobsPath}/${jobName}`]: json(200, active),
  });

  expect(calls.some((call) => call.method === "PUT")).toBe(false);
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

function finishedOwnRun(put: ApiResponse): Record<string, ApiResponse> {
  return {
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: json(200, { items: [pending] }),
    [`GET ${jobsPath}/${jobName}`]: json(200, ownJob(finished)),
    [`PUT ${statusPath}`]: put,
  };
}

test("records Failed for an own run that no status records once it has finished, and deletes and creates nothing", async () => {
  const calls = await passOver(finishedOwnRun(json(200, {})));

  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
    status: {
      phase: "Failed",
      message: expect.stringContaining("request again"),
    },
  });
});

test("with the status write failing on each pass, deletes and creates nothing, and records Failed once the write works", async () => {
  const failing = await passOver(
    finishedOwnRun(json(500, { message: "unavailable" })),
  );
  expect(failing.some((call) => call.method === "DELETE")).toBe(false);
  expect(failing.some((call) => call.method === "POST")).toBe(false);

  const recovered = await passOver(finishedOwnRun(json(200, {})));
  expect(recovered.some((call) => call.method === "DELETE")).toBe(false);
  expect(recovered.some((call) => call.method === "POST")).toBe(false);
  expect(recovered.find((call) => call.method === "PUT")?.body).toMatchObject({
    status: { phase: "Failed" },
  });
});
