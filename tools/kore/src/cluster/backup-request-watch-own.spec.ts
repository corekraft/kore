import { expect, test, vi } from "vitest";
import type { ApiResponse } from "./backup-freshness-store.js";
import { startBackupRun } from "./backup-request-job.js";
import {
  cronJob,
  cronJobPath,
  fakeApi,
  finished,
  json,
  jobName,
  jobsPath,
  namespace,
  requestLabel,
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
    creationTimestamp: "2026-12-18T10:00:00Z",
  },
};

function ownJob(status: Record<string, unknown>) {
  return {
    metadata: {
      name: jobName,
      uid: "uid-current",
      labels: { [runLabel]: namespace, [requestLabel]: requestName },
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

test("replaces an own run that no status records once it has finished, and records the new run's uid", async () => {
  const finishedRun = ownJob(finished);
  const calls = await passOver({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: json(200, { items: [pending] }),
    [`GET ${jobsPath}/${jobName}`]: json(200, finishedRun),
    [`DELETE ${jobsPath}/${jobName}`]: json(200, {}),
    [`GET ${cronJobPath}`]: cronJob(),
    [`POST ${jobsPath}`]: json(201, { metadata: { uid: "uid-new" } }),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  expect(calls.find((call) => call.method === "DELETE")?.body).toMatchObject({
    preconditions: { uid: "uid-current" },
  });
  expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
    status: { phase: "Started", jobUID: "uid-new" },
  });
});
