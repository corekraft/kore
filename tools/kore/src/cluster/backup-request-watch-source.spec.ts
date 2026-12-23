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
  requestLabel,
  requestName,
  template,
} from "./backup-request-job.fixtures.js";
import { watchBackupRequests } from "./backup-request-watch.js";
import { type BackupRequestObject, runLabel } from "./backup-request.js";

const listPath = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const statusPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${requestName}/status`;
const otherImage = `ghcr.io/example/other-backup@sha256:${"b".repeat(64)}`;

type PodSpec = {
  serviceAccountName: string;
  containers: { image: string }[];
};

function pendingRequest(): BackupRequestObject {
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

function runWithPod(change: (pod: PodSpec) => void) {
  const spec = template();
  const pod = (spec.template as { spec: PodSpec }).spec;
  change(pod);
  return {
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, [requestLabel]: requestName },
    },
    spec,
    status: { active: 1 },
  };
}

function servedWith(run: ReturnType<typeof runWithPod>) {
  return fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [run] }),
    [`GET ${listPath}`]: json(200, { items: [pendingRequest()] }),
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(200, run),
    [`PUT ${statusPath}`]: json(200, {}),
  });
}

function writtenStatus(
  calls: { method: string; path: string; body?: unknown }[],
) {
  const put = calls.find(
    (call) => call.method === "PUT" && call.path.endsWith("/status"),
  );
  return (
    put?.body as { status: { phase: string; message: string } } | undefined
  )?.status;
}

const foreignSources: [string, (pod: PodSpec) => void][] = [
  ["another image", (pod) => (pod.containers[0]!.image = otherImage)],
  ["another serviceAccountName", (pod) => (pod.serviceAccountName = "default")],
];

test.each(foreignSources)(
  "refuses a Job of another source, with %s, that carries the request's labels, and posts no Job",
  async (_case, change) => {
    const { controller, pause } = stopAfterPass();
    const { request, calls } = servedWith(runWithPod(change));

    await watchBackupRequests({
      request,
      start: startBackupRun,
      signal: controller.signal,
      pause,
    });

    expect(calls.some((call) => call.method === "POST")).toBe(false);
    expect(writtenStatus(calls)).toMatchObject({
      phase: "Refused",
      message: expect.stringContaining(
        `the backup job ${jobName} runs a pod that the CronJob kore-backup-daily does not declare`,
      ),
    });
  },
);

test("records its own run as started when the Job runs the pod that the CronJob declares", async () => {
  const { controller, pause } = stopAfterPass();
  const { request, calls } = servedWith(runWithPod(() => {}));

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(writtenStatus(calls)).toMatchObject({ phase: "Started" });
});

test("leaves the request unrecorded when the CronJob cannot be read for its own run, and names the cause on stderr", async () => {
  const { controller, pause } = stopAfterPass();
  const run = runWithPod(() => {});
  const { request, calls } = fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [run] }),
    [`GET ${listPath}`]: json(200, { items: [pendingRequest()] }),
    [`GET ${cronJobPath}`]: json(503, { message: "unavailable" }),
    [`GET ${jobsPath}/${jobName}`]: json(200, run),
    [`PUT ${statusPath}`]: json(200, {}),
  });
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(calls.some((call) => call.method === "PUT")).toBe(false);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining("reading the CronJob failed with HTTP 503"),
  );
  stderr.mockRestore();
});
