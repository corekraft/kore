import { expect, test, vi } from "vitest";
import { startBackupRun } from "./backup-request-job.js";
import {
  claimedJob,
  cronJob,
  cronJobPath,
  fakeApi,
  json,
  jobName,
  jobsPath,
  namespace,
  requestName,
  template,
} from "./backup-request-job.fixtures.js";
import { watchBackupRequests } from "./backup-request-watch.js";
import type { BackupRequestObject, StartRun } from "./backup-request.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = (requestNamespace: string, name: string) =>
  `/apis/backup.kore.dev/v1alpha1/namespaces/${requestNamespace}/backuprequests/${name}/status`;

function pending(
  name: string,
  requestNamespace: string,
  created: string,
): BackupRequestObject {
  return {
    metadata: {
      name,
      namespace: requestNamespace,
      resourceVersion: "3",
      creationTimestamp: created,
    },
  };
}

function listing(...items: BackupRequestObject[]) {
  return json(200, { items });
}

function stopAfterPass() {
  const controller = new AbortController();
  const pause = vi.fn(async () => controller.abort());
  return { controller, pause };
}

test("records Started on a pending request, then ends when the signal fires after one pass", async () => {
  const { controller, pause } = stopAfterPass();
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      pending(requestName, namespace, "2026-12-18T10:00:00Z"),
    ),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath(namespace, requestName)}`]: json(200, {}),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  const status = calls.find(
    (call) => call.method === "PUT" && call.path.endsWith("/status"),
  );
  expect(status?.body).toMatchObject({ status: { phase: "Started" } });
  expect(pause).toHaveBeenCalledTimes(1);
});

test("starts every run from the CronJob template, so the Job differs from it only in --databases", async () => {
  const { controller, pause } = stopAfterPass();
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      pending(requestName, namespace, "2026-12-18T10:00:00Z"),
    ),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath(namespace, requestName)}`]: json(200, {}),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(calls.some((call) => call.method === "POST")).toBe(true);
  const expected = template();
  const args = (
    expected.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args;
  args[2] = JSON.stringify([
    { namespace: "auth--nonprod", database: "auth-db" },
  ]);
  expect(claimedJob(calls).spec).toEqual(expected);
});

test("ends after the request in progress when the signal fires, and serves no later request", async () => {
  const controller = new AbortController();
  const pause = vi.fn(async () => {});
  const start: StartRun = async () => {
    controller.abort();
    return jobName;
  };
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      pending("auth-backup", namespace, "2026-12-18T10:00:00Z"),
      pending("billing-backup", "billing--nonprod", "2026-12-18T10:01:00Z"),
    ),
    [`PUT ${statusPath(namespace, "auth-backup")}`]: json(200, {}),
    [`PUT ${statusPath("billing--nonprod", "billing-backup")}`]: json(200, {}),
  });

  await watchBackupRequests({
    request,
    start,
    signal: controller.signal,
    pause,
  });

  const written = calls
    .filter((call) => call.method === "PUT")
    .map((call) => call.path);
  expect(written).toEqual([statusPath(namespace, "auth-backup")]);
  expect(pause).not.toHaveBeenCalled();
});

test("lists nothing when the signal has already fired", async () => {
  const controller = new AbortController();
  controller.abort();
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause: vi.fn(async () => {}),
  });

  expect(calls).toEqual([]);
});

test("lists the requests again after each pause, until the signal fires", async () => {
  const controller = new AbortController();
  const pause = vi
    .fn<(milliseconds: number, signal: AbortSignal) => Promise<void>>()
    .mockImplementationOnce(async () => {})
    .mockImplementationOnce(async () => controller.abort());
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  const lists = calls.filter((call) => call.path === listPath);
  expect(lists).toHaveLength(4);
  expect(pause).toHaveBeenCalledWith(expect.any(Number), controller.signal);
});

test("runs the result pass before the serve pass, so a finished run is recorded before a new one starts", async () => {
  const { controller, pause } = stopAfterPass();
  const finished = {
    ...pending(requestName, namespace, "2026-12-18T10:00:00Z"),
    status: { phase: "Started" },
  };
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      finished,
      pending("auth-next", namespace, "2026-12-18T10:05:00Z"),
    ),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath(namespace, requestName)}`]: json(200, {}),
    [`PUT ${statusPath(namespace, "auth-next")}`]: json(200, {}),
  });

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  const resultWrite = calls.findIndex(
    (call) =>
      call.method === "PUT" && call.path === statusPath(namespace, requestName),
  );
  const newRun = calls.findIndex(
    (call) => call.method === "POST" && call.path === jobsPath,
  );
  expect(resultWrite).toBeGreaterThan(-1);
  expect(resultWrite).toBeLessThan(newRun);
});

test("beats once at the top of each pass, before the first request of that pass", async () => {
  const controller = new AbortController();
  const pause = vi
    .fn<(milliseconds: number, signal: AbortSignal) => Promise<void>>()
    .mockImplementationOnce(async () => {})
    .mockImplementationOnce(async () => controller.abort());
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(),
  });
  const requestsAtBeat: number[] = [];

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
    beat: () => {
      requestsAtBeat.push(calls.length);
    },
  });

  expect(requestsAtBeat).toHaveLength(2);
  expect(requestsAtBeat[0]).toBe(0);
  expect(requestsAtBeat[1]).toBeGreaterThan(0);
});

test("beats nothing when the signal has already fired", async () => {
  const controller = new AbortController();
  controller.abort();
  const beat = vi.fn();

  await watchBackupRequests({
    request: fakeApi({}).request,
    start: startBackupRun,
    signal: controller.signal,
    pause: vi.fn(async () => {}),
    beat,
  });

  expect(beat).not.toHaveBeenCalled();
});

test("names the request and its cause on stderr when the result cannot be written, so the next pass checks it again", async () => {
  const { controller, pause } = stopAfterPass();
  const { request } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      pending(requestName, namespace, "2026-12-18T10:00:00Z"),
    ),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath(namespace, requestName)}`]: json(500, {
      message: "unavailable",
    }),
  });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining(
      `the backup request ${namespace}/${requestName} has no result recorded, so the next pass checks it again`,
    ),
  );
  stderr.mockRestore();
});

test("prints nothing on stderr when the result is recorded", async () => {
  const { controller, pause } = stopAfterPass();
  const { request } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [] }),
    [`GET ${listPath}`]: listing(
      pending(requestName, namespace, "2026-12-18T10:00:00Z"),
    ),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
    [`PUT ${statusPath(namespace, requestName)}`]: json(200, {}),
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
