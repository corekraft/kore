import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  backupJobNamespace,
  dailyBackupCronJob,
  freshnessConfigMap,
  freshnessNamespace,
} from "./backup-records.js";

export const backupRequestLabel = "kore.dev/backup-request";

const requestsPath = `/api/v1/configmaps?labelSelector=${encodeURIComponent(`${backupRequestLabel}=true`)}`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;
const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const freshnessPath = `/api/v1/namespaces/${freshnessNamespace}/configmaps/${freshnessConfigMap}`;

export interface ServeOptions {
  request: ApiRequest;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  waitMs: number;
  pollMs: number;
}

export interface ServedRequest {
  request: string;
  status: "succeeded" | "failed";
}

export interface ServeOutcome {
  served: ServedRequest[];
}

interface RequestObject {
  metadata: { name: string; namespace: string; resourceVersion?: string };
  data?: Record<string, string>;
}

interface JobTemplate {
  spec: {
    template: { spec: { containers: { args?: string[] }[] } };
  };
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

async function readFreshness(
  request: ApiRequest,
): Promise<Map<string, string>> {
  const response = await request("GET", freshnessPath);
  if (response.status === 404) {
    return new Map();
  }
  const data =
    (parseBody(expectOk(response, "reading the freshness record")).data as
      Record<string, string> | undefined) ?? {};
  return new Map(Object.entries(data));
}

function timeOf(record: string | undefined): string | undefined {
  if (record === undefined) {
    return undefined;
  }
  return (JSON.parse(record) as { time?: string }).time;
}

function clustersOf(template: JobTemplate): string[] {
  const args = template.spec.template.spec.containers[0]?.args ?? [];
  const index = args.indexOf("--databases");
  const entries = JSON.parse(args[index + 1] ?? "[]") as { cluster: string }[];
  return entries.map((entry) => entry.cluster);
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

async function readTemplate(request: ApiRequest): Promise<JobTemplate> {
  const response = await request("GET", cronJobPath);
  if (response.status === 404) {
    throw new Error(
      `the CronJob ${dailyBackupCronJob} is missing in ${backupJobNamespace}, so there is no job template to run: apply the platform config that ships it`,
    );
  }
  const cron = parseBody(expectOk(response, "reading the CronJob"));
  return (cron.spec as { jobTemplate: JobTemplate }).jobTemplate;
}

function jobFailure(job: Record<string, unknown>): string | undefined {
  const status = (job.status ?? {}) as {
    failed?: number;
    conditions?: { type: string; reason?: string }[];
  };
  const failed = (status.conditions ?? []).find(
    (condition) => condition.type === "Failed",
  );
  if (failed !== undefined) {
    return failed.reason ?? "failed";
  }
  return (status.failed ?? 0) > 0 ? "failed" : undefined;
}

async function waitForManifests(
  options: ServeOptions,
  job: string,
  clusters: string[],
  baseline: Map<string, string>,
): Promise<void> {
  const deadline = options.now().getTime() + options.waitMs;
  for (;;) {
    const current = parseBody(
      expectOk(
        await options.request("GET", `${jobsPath}/${job}`),
        "reading the backup job",
      ),
    );
    const reason = jobFailure(current);
    if (reason !== undefined) {
      throw new Error(
        `the backup job ${job} failed: ${reason}. Read its log with kubectl logs job/${job} -n ${backupJobNamespace}`,
      );
    }
    const fresh = await readFreshness(options.request);
    const missing = clusters.filter(
      (cluster) => timeOf(fresh.get(cluster)) === timeOf(baseline.get(cluster)),
    );
    if (missing.length === 0) {
      return;
    }
    const status = (current.status ?? {}) as { succeeded?: number };
    if ((status.succeeded ?? 0) > 0) {
      throw new Error(
        `the backup job ${job} completed without recording a manifest for ${missing.join(", ")}`,
      );
    }
    if (options.now().getTime() >= deadline) {
      throw new Error(
        `the backup job ${job} recorded no new manifest for ${missing.join(", ")} within the ${Math.round(options.waitMs / 1000)}-second wait; it may still be running`,
      );
    }
    await options.sleep(options.pollMs);
  }
}

async function runOne(
  options: ServeOptions,
  item: RequestObject,
): Promise<string> {
  await refuseActiveDaily(options.request);
  const template = await readTemplate(options.request);
  const clusters = clustersOf(template);
  const baseline = await readFreshness(options.request);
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
      spec: template.spec,
    }),
    `starting the backup job ${job}`,
  );
  await waitForManifests(options, job, clusters, baseline);
  return `backed up ${clusters.join(", ")}`;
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
      const message = await runOne(options, item);
      await writeStatus(options.request, item, "succeeded", message);
      served.push({ request: name, status: "succeeded" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await writeStatus(options.request, item, "failed", message);
      served.push({ request: name, status: "failed" });
    }
  }
  return { served };
}
