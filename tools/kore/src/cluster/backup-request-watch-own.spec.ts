import { expect, test, vi } from "vitest";
import { startBackupRun } from "./backup-request-job.js";
import {
  fakeApi,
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

test("records the uid of the own Job it finds when an earlier status write was lost, so the retry matches an uninterrupted run", async () => {
  const controller = new AbortController();
  const pause = vi.fn(async () => controller.abort());
  const own = {
    metadata: {
      name: jobName,
      uid: "uid-new",
      labels: { [runLabel]: namespace, [requestLabel]: requestName },
    },
    status: { active: 1 },
  };
  const pending: BackupRequestObject = {
    metadata: {
      name: requestName,
      namespace,
      resourceVersion: "3",
      creationTimestamp: "2026-12-18T10:00:00Z",
    },
  };
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [own] }),
    [`GET ${listPath}`]: json(200, { items: [pending] }),
    [`GET ${jobsPath}/${jobName}`]: json(200, own),
    [`PUT ${statusPath}`]: json(200, {}),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  const status = calls.find((call) => call.method === "PUT");
  expect(status?.body).toMatchObject({
    status: { phase: "Started", jobUID: "uid-new" },
  });
});
