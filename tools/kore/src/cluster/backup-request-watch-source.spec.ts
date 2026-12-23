import { expect, test, vi } from "vitest";
import { startBackupRun } from "./backup-request-job.js";
import {
  cronJob,
  cronJobPath,
  fakeApi,
  json,
  jobName,
  jobsPath,
  madeByWatcher,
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
  containers: {
    image: string;
    command?: string[];
    args?: string[];
    env?: { name: string; value: string }[];
  }[];
  volumes?: { name: string }[];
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

async function runWithPod(change: (pod: PodSpec) => void) {
  const made = await madeByWatcher();
  change((made.spec.template as { spec: PodSpec }).spec);
  return { ...made, status: { active: 1 } };
}

function servedWith(run: unknown, cron = cronJob()) {
  return fakeApi({
    [`GET ${jobsPath}`]: json(200, { items: [run] }),
    [`GET ${listPath}`]: json(200, { items: [pendingRequest()] }),
    [`GET ${cronJobPath}`]: cron,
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
  [
    "other args",
    (pod) => (pod.containers[0]!.args = ["kore-backup", "--databases", "[]"]),
  ],
  [
    "another command",
    (pod) => (pod.containers[0]!.command = ["/bin/sh", "-c", "id"]),
  ],
  [
    "an extra env variable",
    (pod) => (pod.containers[0]!.env = [{ name: "EXTRA", value: "1" }]),
  ],
  [
    "an extra volume",
    (pod) => (pod.volumes = [...(pod.volumes ?? []), { name: "host" }]),
  ],
];

test.each(foreignSources)(
  "refuses a Job of another source, with %s, that carries the request's labels, and posts no Job",
  async (_case, change) => {
    const { controller, pause } = stopAfterPass();
    const { request, calls } = servedWith(await runWithPod(change));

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
        `the backup job ${jobName} differs from the spec the watcher recorded when it made it`,
      ),
    });
  },
);

test("refuses a Job that carries the request's labels but no recorded spec digest, and posts no Job", async () => {
  const { controller, pause } = stopAfterPass();
  const { request, calls } = servedWith({
    metadata: {
      name: jobName,
      labels: { [runLabel]: namespace, [requestLabel]: requestName },
    },
    spec: template(),
    status: { active: 1 },
  });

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
      `the backup job ${jobName} has no spec digest recorded by the watcher`,
    ),
  });
});

test("records its own run as started when the Job still runs the spec the watcher recorded", async () => {
  const { controller, pause } = stopAfterPass();
  const { request, calls } = servedWith(await runWithPod(() => {}));

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(writtenStatus(calls)).toMatchObject({ phase: "Started" });
});

test("records its own run as started when the CronJob has moved on to another image, because the run keeps the spec it recorded", async () => {
  const { controller, pause } = stopAfterPass();
  const moved = template();
  (
    moved.template as { spec: { containers: { image: string }[] } }
  ).spec.containers[0]!.image = otherImage;
  const { request, calls } = servedWith(
    await runWithPod(() => {}),
    json(200, { spec: { jobTemplate: { spec: moved } } }),
  );

  await watchBackupRequests({
    request,
    start: startBackupRun,
    signal: controller.signal,
    pause,
  });

  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(writtenStatus(calls)).toMatchObject({ phase: "Started" });
});
