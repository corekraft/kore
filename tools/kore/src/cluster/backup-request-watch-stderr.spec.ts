import { expect, test, vi } from "vitest";
import { startBackupRun } from "./backup-request-job.js";
import {
  cronJob,
  cronJobPath,
  fakeApi,
  json,
  jobName,
  jobsPath,
  namespace,
  requestName,
} from "./backup-request-job.fixtures.js";
import { watchBackupRequests } from "./backup-request-watch.js";
import type { BackupRequestObject } from "./backup-request.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;

function pending(): BackupRequestObject {
  return {
    metadata: {
      name: requestName,
      namespace,
      resourceVersion: "3",
      creationTimestamp: "2026-12-18T10:00:00Z",
    },
  };
}

function stopAfterPass() {
  const controller = new AbortController();
  const pause = vi.fn(async () => controller.abort());
  return { controller, pause };
}

test("names the request and its cause on stderr when the result cannot be written, so the next pass checks it again", async () => {
  const { controller, pause } = stopAfterPass();
  const { request } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: json(200, { items: [pending()] }),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath}`]: json(500, { message: "unavailable" }),
  });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(stderr).toHaveBeenCalledWith(
    expect.stringMatching(
      new RegExp(
        `the backup request ${namespace}/${requestName} has no result recorded.*HTTP 500.*unavailable`,
      ),
    ),
  );
  stderr.mockRestore();
});

test("names a result that cannot be read on stderr, so the next pass reads it again", async () => {
  const { controller, pause } = stopAfterPass();
  const started = { ...pending(), status: { phase: "Started" } };
  const { request } = fakeApi({
    [`GET ${listPath}`]: json(200, { items: [started] }),
    [`GET ${jobsPath}/${jobName}`]: json(500, { message: "unavailable" }),
  });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(stderr).toHaveBeenCalledWith(
    expect.stringMatching(
      new RegExp(
        `the backup request ${namespace}/${requestName} has no result recorded.*the result was not recorded, because.*HTTP 500`,
      ),
    ),
  );
  stderr.mockRestore();
});

test("prints nothing on stderr when the result is recorded", async () => {
  const { controller, pause } = stopAfterPass();
  const { request } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: json(200, { items: [pending()] }),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath}`]: json(200, {}),
  });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(stderr).not.toHaveBeenCalled();
  stderr.mockRestore();
});
