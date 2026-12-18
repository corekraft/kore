import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";
import {
  type BackupRequestObject,
  expectOk,
  jobNameOf,
  Refusal,
  requestLabel,
  runLabel,
} from "./backup-request.js";

const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;

interface JobObject {
  metadata: { name: string; labels?: Record<string, string> };
  status?: { active?: number };
}

interface PodTemplateSpec {
  template: { spec: { containers: { args: string[] }[] } };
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
  const spec = structuredClone(template) as unknown as PodTemplateSpec;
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

async function readJob(
  request: ApiRequest,
  path: string,
): Promise<JobObject | undefined> {
  const response: ApiResponse = await request("GET", path);
  if (response.status === 404) {
    return undefined;
  }
  return JSON.parse(expectOk(response, `reading the job at ${path}`).body);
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
  const holder = existing.metadata.labels?.[requestLabel];
  if (holder === item.metadata.name) {
    return existing.metadata.name;
  }
  if ((existing.status?.active ?? 0) > 0) {
    throw new Refusal(
      `the backup job ${existing.metadata.name} is still running for the request ${holder ?? "of another namespace"}, so this request waits: request again once it finishes`,
    );
  }
  expectOk(await request("DELETE", path), "deleting the finished backup job");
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
  if (holder?.metadata.labels?.[requestLabel] === name) {
    return job;
  }
  throw new Refusal(
    `the backup job ${job} is held by the request ${holder?.metadata.labels?.[requestLabel] ?? "of another namespace"}, so this request waits: request again once it finishes`,
  );
}
