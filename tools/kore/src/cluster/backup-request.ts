import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";

export const backupRequestGroup = "backup.kore.dev";

const requestsPath = `/apis/${backupRequestGroup}/v1alpha1/backuprequests`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;
const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const runLabel = "kore.dev/backup-namespace";

export type RequestPhase = "Started" | "Failed" | "Refused";

export interface ServedRequest {
  request: string;
  phase: RequestPhase | "Unrecorded";
  message: string;
}

export interface ServeOptions {
  request: ApiRequest;
}

interface BackupRequestObject {
  metadata: { name: string; namespace: string; resourceVersion?: string };
  spec?: Record<string, unknown>;
  status?: { phase?: string };
}

interface JobSummary {
  metadata: { name: string; labels?: Record<string, string> };
  status?: { active?: number };
}

class Refusal extends Error {}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function expectOk(response: ApiResponse, action: string): ApiResponse {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `${action} failed with HTTP ${response.status}: ${response.body.trim()}`,
    );
  }
  return response;
}

function listItems<T>(response: ApiResponse): T[] {
  const body = JSON.parse(response.body || "{}") as { items?: T[] };
  return body.items ?? [];
}

async function readJobTemplate(
  request: ApiRequest,
): Promise<Record<string, unknown>> {
  const response = await request("GET", cronJobPath);
  if (response.status === 404) {
    throw new Error(
      `the CronJob ${dailyBackupCronJob} is missing in ${backupJobNamespace}, so there is no job template to run: apply the platform config that ships it`,
    );
  }
  const cron = JSON.parse(expectOk(response, "reading the CronJob").body) as {
    spec: { jobTemplate: { spec: Record<string, unknown> } };
  };
  return cron.spec.jobTemplate.spec;
}

function claimedTemplate(
  template: Record<string, unknown>,
  namespace: string,
): Record<string, unknown> {
  const spec = structuredClone(template) as {
    template: { spec: { containers: { args: string[] }[] } };
  };
  const args = spec.template.spec.containers[0]?.args ?? [];
  const index = args.indexOf("--databases");
  if (index === -1) {
    throw new Error(
      `the CronJob ${dailyBackupCronJob} has no --databases argument in its container, so the watcher cannot limit a run to one database: apply the platform config that ships it`,
    );
  }
  const entries = JSON.parse(args[index + 1] ?? "[]") as {
    namespace: string;
  }[];
  const claimed = entries.filter((entry) => entry.namespace === namespace);
  if (claimed.length === 0) {
    throw new Refusal(
      `the namespace ${namespace} claims no database in the CronJob ${dailyBackupCronJob}, so there is nothing to back up for it: add its database to the platform config`,
    );
  }
  args[index + 1] = JSON.stringify(claimed);
  return spec as unknown as Record<string, unknown>;
}

async function startJob(
  request: ApiRequest,
  item: BackupRequestObject,
): Promise<string> {
  const { namespace, name, resourceVersion } = item.metadata;
  const named = Object.keys(item.spec ?? {});
  if (named.length > 0) {
    throw new Refusal(
      `the request ${namespace}/${name} sets ${named.join(", ")}, but a request names no database or namespace: remove those fields, and the watcher backs up the database that its namespace claims`,
    );
  }
  const active = listItems<JobSummary>(
    expectOk(await request("GET", jobsPath), "listing the backup jobs"),
  ).filter((run) => (run.status?.active ?? 0) > 0);
  const job = `${dailyBackupCronJob}-request-${namespace}-${resourceVersion ?? "0"}`;
  if (active.some((run) => run.metadata.name === job)) {
    return job;
  }
  const own = active.find(
    (run) => run.metadata.labels?.[runLabel] === namespace,
  );
  if (own !== undefined) {
    throw new Refusal(
      `a backup for namespace ${namespace} is running as the job ${own.metadata.name}; its result is recorded in that job's request, so request again once it finishes`,
    );
  }
  if (active[0] !== undefined) {
    throw new Refusal(
      `the backup job ${active[0].metadata.name} is active in ${backupJobNamespace}, so a second dump would run beside it: wait for it to finish, then request again`,
    );
  }
  const spec = claimedTemplate(await readJobTemplate(request), namespace);
  const response = await request("POST", jobsPath, {
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: {
      name: job,
      namespace: backupJobNamespace,
      labels: { [runLabel]: namespace },
    },
    spec,
  });
  if (response.status !== 409) {
    expectOk(response, `starting the backup job ${job}`);
  }
  return job;
}

async function recordStatus(
  request: ApiRequest,
  item: BackupRequestObject,
  phase: RequestPhase,
  message: string,
): Promise<string | undefined> {
  const { namespace, name, resourceVersion } = item.metadata;
  try {
    expectOk(
      await request(
        "PUT",
        `/apis/${backupRequestGroup}/v1alpha1/namespaces/${namespace}/backuprequests/${name}/status`,
        {
          apiVersion: `${backupRequestGroup}/v1alpha1`,
          kind: "BackupRequest",
          metadata: { name, namespace, resourceVersion },
          status: { phase, message },
        },
      ),
      "recording the result on the request status",
    );
    return undefined;
  } catch (error) {
    return errorText(error);
  }
}

export async function serveBackupRequests(
  options: ServeOptions,
): Promise<{ served: ServedRequest[] }> {
  const items = listItems<BackupRequestObject>(
    expectOk(
      await options.request("GET", requestsPath),
      "listing the backup requests",
    ),
  );
  const served: ServedRequest[] = [];
  for (const item of items) {
    if (item.status?.phase !== undefined) {
      continue;
    }
    const name = `${item.metadata.namespace}/${item.metadata.name}`;
    let phase: RequestPhase;
    let message: string;
    try {
      message = `started the backup job ${await startJob(options.request, item)}`;
      phase = "Started";
    } catch (error) {
      phase = error instanceof Refusal ? "Refused" : "Failed";
      message = errorText(error);
    }
    const unrecorded = await recordStatus(
      options.request,
      item,
      phase,
      message,
    );
    served.push(
      unrecorded === undefined
        ? { request: name, phase, message }
        : { request: name, phase: "Unrecorded", message: unrecorded },
    );
  }
  return { served };
}
