import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";
import {
  type BackupRequestObject,
  expectOk,
  isActive,
  isOwnRun,
  jobNameOf,
  type JobSummary,
  Refusal,
  requestLabel,
  runLabel,
} from "./backup-request.js";

const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;

interface PodTemplateSpec {
  template: { spec: { containers: { args: string[] }[] } };
}

function parseOrExplain(text: string, call: string, fix: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${call} did not return JSON, ${fix}`);
  }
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
  const cron = parseOrExplain(
    expectOk(response, "reading the CronJob").body,
    `reading the CronJob ${dailyBackupCronJob}`,
    "so there is no job template to read: check that the API server answers the CronJob path with JSON, then the next pass retries the request",
  ) as { spec: { jobTemplate: { spec: Record<string, unknown> } } };
  return cron.spec.jobTemplate.spec;
}

function claimedTemplate(
  template: Record<string, unknown>,
  namespace: string,
): Record<string, unknown> {
  const spec = structuredClone(template) as unknown as PodTemplateSpec;
  const args = spec.template.spec.containers[0]?.args ?? [];
  const index = args.indexOf("--databases");
  if (index === -1) {
    throw new Error(
      `the CronJob ${dailyBackupCronJob} has no --databases argument in its container, so the watcher cannot limit a run to one database: apply the platform config that ships it`,
    );
  }
  const entries = parseOrExplain(
    args[index + 1] ?? "[]",
    `the CronJob ${dailyBackupCronJob} has a --databases argument that is not JSON`,
    "so the watcher cannot limit a run to one database: apply the platform config that ships it",
  ) as { namespace: string }[];
  const claimed = entries.filter((entry) => entry.namespace === namespace);
  if (claimed.length === 0) {
    throw new Refusal(
      `the namespace ${namespace} claims no database in the CronJob ${dailyBackupCronJob}, so there is nothing to back up for it: add its database to the platform config`,
    );
  }
  args[index + 1] = JSON.stringify(claimed);
  return spec as unknown as Record<string, unknown>;
}

async function readJob(
  request: ApiRequest,
  path: string,
): Promise<JobSummary | undefined> {
  const response: ApiResponse = await request("GET", path);
  if (response.status === 404) {
    return undefined;
  }
  return parseOrExplain(
    expectOk(response, `reading the backup job ${path}`).body,
    `reading the backup job ${path}`,
    "so this pass cannot tell whether a run holds its name: check that the API server answers the Jobs path with JSON, then the next pass retries the request",
  ) as JobSummary;
}

async function clearFinishedJob(
  request: ApiRequest,
  item: BackupRequestObject,
  path: string,
): Promise<string | undefined> {
  const existing = await readJob(request, path);
  if (existing === undefined) {
    return undefined;
  }
  if (isOwnRun(item, existing)) {
    return existing.metadata.name;
  }
  if (isActive(existing)) {
    const holder =
      existing.metadata.labels?.[requestLabel] ?? "named on no label";
    throw new Refusal(
      `the backup job ${existing.metadata.name} is still running for the request ${holder}, so this request waits: request again once it finishes`,
    );
  }
  const uid = existing.metadata.uid;
  if (uid === undefined) {
    throw new Error(
      `the backup job ${existing.metadata.name} has no uid, so it cannot be deleted only if it is still the one that was read: check that the Jobs API returns metadata.uid, then the next pass retries the request`,
    );
  }
  const deleted = await request("DELETE", path, {
    apiVersion: "v1",
    kind: "DeleteOptions",
    propagationPolicy: "Background",
    preconditions: { uid },
  });
  if (deleted.status === 404 || deleted.status === 409) {
    throw new Refusal(
      `the backup job ${existing.metadata.name} changed while this pass read it, so this request waits: request again once the pass reads it again`,
    );
  }
  expectOk(deleted, "deleting the finished backup job");
  return undefined;
}

export async function startBackupRun(
  request: ApiRequest,
  item: BackupRequestObject,
): Promise<string> {
  const { namespace, name } = item.metadata;
  const job = jobNameOf(item);
  const path = `${jobsPath}/${job}`;
  const own = await clearFinishedJob(request, item, path);
  if (own !== undefined) {
    return own;
  }
  const spec = claimedTemplate(await readJobTemplate(request), namespace);
  const response = await request("POST", jobsPath, {
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: {
      name: job,
      namespace: backupJobNamespace,
      labels: { [runLabel]: namespace, [requestLabel]: name },
    },
    spec,
  });
  if (response.status !== 409) {
    expectOk(response, `starting the backup job ${job}`);
    return job;
  }
  const holder = await readJob(request, path);
  if (holder !== undefined && isOwnRun(item, holder)) {
    return job;
  }
  const holderName =
    holder?.metadata.labels?.[requestLabel] ?? "named on no label";
  throw new Refusal(
    `the backup job ${job} is held by the request ${holderName}, so this request waits: request again once it finishes`,
  );
}
