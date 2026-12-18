import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";

export const backupRequestLabel = "kore.dev/backup-request";

const requestsPath = `/api/v1/configmaps?labelSelector=${encodeURIComponent(`${backupRequestLabel}=true`)}`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;
const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;

export interface ServeOptions {
  request: ApiRequest;
  now: () => Date;
}

export interface ServedRequest {
  request: string;
  status: "started" | "failed";
}

export interface ServeOutcome {
  served: ServedRequest[];
}

interface RequestObject {
  metadata: { name: string; namespace: string; resourceVersion?: string };
  data?: Record<string, string>;
}

function expectOk(response: ApiResponse, action: string): ApiResponse {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `${action} failed with HTTP ${response.status}: ${response.body.trim()}`,
    );
  }
  return response;
}

function parseBody(response: ApiResponse): Record<string, unknown> {
  return JSON.parse(response.body || "{}") as Record<string, unknown>;
}

async function refuseActiveDaily(request: ApiRequest): Promise<void> {
  const list = parseBody(
    expectOk(await request("GET", jobsPath), "listing the backup jobs"),
  );
  const items =
    (list.items as {
      metadata: { name: string };
      status?: { active?: number };
    }[]) ?? [];
  const active = items.find(
    (item) =>
      item.metadata.name.startsWith(`${dailyBackupCronJob}-`) &&
      (item.status?.active ?? 0) > 0,
  );
  if (active !== undefined) {
    throw new Error(
      `the backup job ${active.metadata.name} is active in ${backupJobNamespace}, so a second dump would run beside it: wait for it to finish, then request again`,
    );
  }
}

async function readJobSpec(request: ApiRequest): Promise<unknown> {
  const response = await request("GET", cronJobPath);
  if (response.status === 404) {
    throw new Error(
      `the CronJob ${dailyBackupCronJob} is missing in ${backupJobNamespace}, so there is no job template to run: apply the platform config that ships it`,
    );
  }
  const cron = parseBody(expectOk(response, "reading the CronJob"));
  return (cron.spec as { jobTemplate: { spec: unknown } }).jobTemplate.spec;
}

async function startJob(
  options: ServeOptions,
  item: RequestObject,
): Promise<string> {
  await refuseActiveDaily(options.request);
  const spec = await readJobSpec(options.request);
  const stamp = options.now().toISOString().replace(/\D/g, "").slice(0, 14);
  const job = `${dailyBackupCronJob}-request-${item.metadata.name}-${stamp}`;
  expectOk(
    await options.request("POST", jobsPath, {
      apiVersion: "batch/v1",
      kind: "Job",
      metadata: {
        name: job,
        namespace: backupJobNamespace,
        labels: { [backupRequestLabel]: item.metadata.name },
      },
      spec,
    }),
    `starting the backup job ${job}`,
  );
  return job;
}

async function writeStatus(
  request: ApiRequest,
  item: RequestObject,
  status: ServedRequest["status"],
  message: string,
): Promise<void> {
  const path = `/api/v1/namespaces/${item.metadata.namespace}/configmaps/${item.metadata.name}`;
  expectOk(
    await request("PUT", path, {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: {
        name: item.metadata.name,
        namespace: item.metadata.namespace,
        resourceVersion: item.metadata.resourceVersion,
        labels: { [backupRequestLabel]: "true" },
      },
      data: { ...item.data, status, message },
    }),
    `recording the result in ${item.metadata.namespace}/${item.metadata.name}`,
  );
}

export async function serveBackupRequests(
  options: ServeOptions,
): Promise<ServeOutcome> {
  const list = parseBody(
    expectOk(
      await options.request("GET", requestsPath),
      "listing the backup requests",
    ),
  );
  const items = (list.items as RequestObject[] | undefined) ?? [];
  const served: ServedRequest[] = [];
  for (const item of items) {
    if (item.data?.status !== undefined) {
      continue;
    }
    const name = `${item.metadata.namespace}/${item.metadata.name}`;
    try {
      const job = await startJob(options, item);
      await writeStatus(
        options.request,
        item,
        "started",
        `started the backup job ${job}`,
      );
      served.push({ request: name, status: "started" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await writeStatus(options.request, item, "failed", message);
      served.push({ request: name, status: "failed" });
    }
  }
  return { served };
}
