import { vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { runLabel } from "./backup-request.js";
import { startBackupRun } from "./backup-request-job.js";

export const cronJobPath =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
export const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
export const jobName = "kore-backup-daily-request-auth--nonprod";
export const requestName = "auth-backup";
export const namespace = "auth--nonprod";
export const requestLabel = "kore.dev/backup-request";
export const digest = `sha256:${"a".repeat(64)}`;
export const pinnedImage = `ghcr.io/corekraft/kore-backup@${digest}`;

export const databases = JSON.stringify([
  { namespace: "auth--nonprod", database: "auth-db" },
  { namespace: "billing--nonprod", database: "billing-db" },
]);

export function template(): Record<string, unknown> {
  return {
    backoffLimit: 0,
    activeDeadlineSeconds: 3600,
    template: {
      spec: {
        restartPolicy: "Never",
        serviceAccountName: "kore-backup",
        securityContext: { runAsNonRoot: true },
        containers: [
          {
            name: "backup",
            image: pinnedImage,
            args: [
              "kore-backup",
              "--databases",
              databases,
              "--password-dir",
              "/secrets/passwords",
            ],
            volumeMounts: [{ name: "passwords", mountPath: "/secrets" }],
          },
        ],
        volumes: [{ name: "passwords", secret: { secretName: "backup-pw" } }],
      },
    },
  };
}

export function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

export function fakeApi(responses: Record<string, ApiResponse>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    return responses[key] ?? json(404, { message: "not found" });
  });
  return { request, calls };
}

export function requestObject() {
  return {
    metadata: { name: requestName, namespace, resourceVersion: "7" },
  };
}

export function cronJob(): ApiResponse {
  return json(200, { spec: { jobTemplate: { spec: template() } } });
}

export function jobFor(
  holder: string,
  status: Record<string, unknown>,
  labels: Record<string, string> = {
    [runLabel]: namespace,
    [requestLabel]: holder,
  },
  uid = "uid-current",
): ApiResponse {
  return json(200, { metadata: { name: jobName, uid, labels }, status });
}

export const finished = { conditions: [{ type: "Complete", status: "True" }] };

export function claimedJob(
  calls: { method: string; path: string; body?: unknown }[],
) {
  const post = calls.find((call) => call.method === "POST");
  return post?.body as { metadata: unknown; spec: Record<string, unknown> };
}

export function cronBody(databasesValue: string): unknown {
  const spec = template();
  (
    spec.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args[2] = databasesValue;
  return { spec: { jobTemplate: { spec } } };
}
export async function madeByWatcher(): Promise<{
  metadata: {
    name: string;
    labels: Record<string, string>;
    annotations: Record<string, string>;
  };
  spec: Record<string, unknown>;
}> {
  const { request, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });
  await startBackupRun(request, requestObject());
  return claimedJob(calls) as never;
}

export function lostRace(
  winner: ApiResponse,
  cron: ApiResponse = cronJob(),
): ApiRequest {
  const reads = [json(404, {}), winner];
  return async (method, path) => {
    if (method === "GET" && path === `${jobsPath}/${jobName}`) {
      return reads.shift()!;
    }
    if (method === "GET" && path === cronJobPath) {
      return cron;
    }
    return json(409, {});
  };
}
