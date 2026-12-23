import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";
import {
  specDigest,
  specDigestAnnotation,
} from "./backup-request-job-record.js";
import {
  type BackupRequestObject,
  backupRequestGroup,
  expectOk,
  isActive,
  isOwnRun,
  jobNameOf,
  type JobSummary,
  Refusal,
  requestLabel,
  runLabel,
  Unchecked,
} from "./backup-request.js";

const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const cronJobPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/cronjobs/${dailyBackupCronJob}`;
const digestPattern = /@sha256:[0-9a-f]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cronShapeError(detail: string): Error {
  return new Error(
    `the CronJob ${dailyBackupCronJob} ${detail}: apply the platform config that ships it`,
  );
}

function jobTemplateOf(cron: unknown): Record<string, unknown> {
  const spec = isRecord(cron) && isRecord(cron.spec) ? cron.spec : {};
  const jobTemplate = isRecord(spec.jobTemplate) ? spec.jobTemplate : {};
  if (!isRecord(jobTemplate.spec)) {
    throw cronShapeError("has no spec.jobTemplate.spec in its body");
  }
  return jobTemplate.spec;
}

function podSpecOf(template: Record<string, unknown>): Record<string, unknown> {
  const pod = isRecord(template.template) ? template.template : {};
  return isRecord(pod.spec) ? pod.spec : {};
}

function imagesOf(podSpec: Record<string, unknown>, field: string): string[] {
  const containers: unknown = podSpec[field];
  if (!Array.isArray(containers)) {
    return [];
  }
  return containers.map((container) =>
    isRecord(container) && typeof container.image === "string"
      ? container.image
      : "(no image)",
  );
}

function refuseUnpinnedTemplate(template: Record<string, unknown>): void {
  const podSpec = podSpecOf(template);
  if (
    typeof podSpec.serviceAccountName !== "string" ||
    podSpec.serviceAccountName === ""
  ) {
    throw cronShapeError("has no serviceAccountName in its pod template");
  }
  for (const field of ["containers", "initContainers"]) {
    for (const image of imagesOf(podSpec, field)) {
      if (!digestPattern.test(image)) {
        throw cronShapeError(
          `has the image ${image} in its ${field} with no digest`,
        );
      }
    }
  }
}

function containerArgs(template: Record<string, unknown>): string[] {
  const podSpec = podSpecOf(template);
  const container = Array.isArray(podSpec.containers)
    ? podSpec.containers[0]
    : undefined;
  if (!isRecord(container)) {
    throw cronShapeError("has no container in its pod template");
  }
  return Array.isArray(container.args) ? (container.args as string[]) : [];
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
  );
  return jobTemplateOf(cron);
}

function claimedTemplate(
  template: Record<string, unknown>,
  namespace: string,
): Record<string, unknown> {
  const spec = structuredClone(template);
  const args = containerArgs(spec);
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
  );
  if (!Array.isArray(entries)) {
    throw cronShapeError("has a --databases value that is not a JSON array");
  }
  const claimed = entries.filter(
    (entry) => isRecord(entry) && entry.namespace === namespace,
  );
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

async function refuseWhileResultPending(
  request: ApiRequest,
  item: BackupRequestObject,
  job: JobSummary,
): Promise<void> {
  const holder = job.metadata.labels?.[requestLabel];
  if (holder === undefined) {
    return;
  }
  const path = `/apis/${backupRequestGroup}/v1alpha1/namespaces/${item.metadata.namespace}/backuprequests/${holder}`;
  const response = await request("GET", path);
  if (response.status === 404) {
    return;
  }
  const held = parseOrExplain(
    expectOk(response, `reading the request ${holder}`).body,
    `reading the request ${holder}`,
    "so this pass cannot tell whether the run has a result: check that the API server answers the request path with JSON, then the next pass retries the request",
  ) as BackupRequestObject;
  if (held.status?.phase === "Succeeded" || held.status?.phase === "Failed") {
    return;
  }
  throw new Refusal(
    `the request ${holder} has no result yet, so this request waits: request again once it has a result`,
  );
}

function podSummary(podSpec: Record<string, unknown>): string {
  const account =
    typeof podSpec.serviceAccountName === "string"
      ? podSpec.serviceAccountName
      : "(none)";
  const images = [
    ...imagesOf(podSpec, "initContainers"),
    ...imagesOf(podSpec, "containers"),
  ];
  return `service account ${account}, images ${JSON.stringify(images)}`;
}

export async function refuseForeignRun(
  request: ApiRequest,
  run: JobSummary,
): Promise<void> {
  const template = await readJobTemplate(request);
  refuseUnpinnedTemplate(template);
  const declared = podSummary(podSpecOf(template));
  const actual = podSummary(podSpecOf(isRecord(run.spec) ? run.spec : {}));
  if (actual === declared) {
    return;
  }
  throw new Refusal(
    `the backup job ${run.metadata.name} runs a pod that the CronJob ${dailyBackupCronJob} does not declare (the job runs ${actual}; the CronJob runs ${declared}), so this request is refused: delete the job with kubectl delete job ${run.metadata.name} --namespace ${backupJobNamespace}, then request again`,
  );
}

export async function checkOwnRun(
  request: ApiRequest,
  run: JobSummary,
): Promise<void> {
  try {
    await refuseForeignRun(request, run);
  } catch (error) {
    if (error instanceof Refusal) {
      throw error;
    }
    const cause = error instanceof Error ? error.message : String(error);
    throw new Unchecked(
      `${cause}. No result is recorded, so the next pass checks this request again while its run is in progress.`,
    );
  }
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
    await checkOwnRun(request, existing);
    return existing.metadata.name;
  }
  if (isActive(existing)) {
    const holder =
      existing.metadata.labels?.[requestLabel] ?? "named on no label";
    throw new Refusal(
      `the backup job ${existing.metadata.name} is still running for the request ${holder}, so this request waits: request again once it finishes`,
    );
  }
  await refuseWhileResultPending(request, item, existing);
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
  const template = await readJobTemplate(request);
  refuseUnpinnedTemplate(template);
  const spec = claimedTemplate(template, namespace);
  const response = await request("POST", jobsPath, {
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: {
      name: job,
      namespace: backupJobNamespace,
      labels: { [runLabel]: namespace, [requestLabel]: name },
      annotations: { [specDigestAnnotation]: specDigest(spec) },
    },
    spec,
  });
  if (response.status !== 409) {
    expectOk(response, `starting the backup job ${job}`);
    return job;
  }
  const holder = await readJob(request, path);
  if (holder !== undefined && isOwnRun(item, holder)) {
    await checkOwnRun(request, holder);
    return job;
  }
  const holderName =
    holder?.metadata.labels?.[requestLabel] ?? "named on no label";
  throw new Refusal(
    `the backup job ${job} is held by the request ${holderName}, so this request waits: request again once it finishes`,
  );
}
