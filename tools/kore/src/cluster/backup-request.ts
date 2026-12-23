import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";

export const backupRequestGroup = "backup.kore.dev";
export const runLabel = "kore.dev/backup-namespace";
export const requestLabel = "kore.dev/backup-request";

export const requestsPath = `/apis/${backupRequestGroup}/v1alpha1/backuprequests`;
const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;

export type RequestPhase = "Started" | "Succeeded" | "Failed" | "Refused";

export interface ServedRequest {
  request: string;
  phase: RequestPhase | "Unrecorded";
  message: string;
}

export interface BackupRequestObject {
  metadata: {
    name: string;
    namespace: string;
    resourceVersion?: string;
    creationTimestamp?: string;
  };
  spec?: Record<string, unknown>;
  status?: { phase?: string };
}

export interface StartedRun {
  job: string;
  uid?: string | undefined;
  created?: boolean;
}

export type StartRun = (
  request: ApiRequest,
  item: BackupRequestObject,
) => Promise<StartedRun>;

export interface ServeOptions {
  request: ApiRequest;
  start: StartRun;
  signal?: AbortSignal;
}

export interface JobSummary {
  metadata: { name: string; uid?: string; labels?: Record<string, string> };
  status?: {
    active?: number;
    conditions?: { type: string; status: string }[];
  };
}

export class Refusal extends Error {}

export class Unrecorded extends Error {}

export function isActive(job: JobSummary): boolean {
  const finished = (job.status?.conditions ?? []).some(
    (condition) =>
      condition.status === "True" &&
      (condition.type === "Complete" || condition.type === "Failed"),
  );
  return !finished;
}

export function jobNameOf(item: BackupRequestObject): string {
  return `${dailyBackupCronJob}-request-${item.metadata.namespace}`;
}

function fixFor(status: number): string {
  if (status === 401 || status === 403) {
    return "The watcher's service account lacks this right: add it to the ClusterRole or Role that the platform config renders for the backup watcher, then apply that config.";
  }
  if (status === 404) {
    return "The object is missing: apply the platform config that ships it, then the next pass serves the request again.";
  }
  if (status === 409) {
    return "Another write changed the object first: read the object again and retry; no result was recorded.";
  }
  return "The API server did not answer as expected: retry the pass; the request stays unserved until it answers.";
}

export function expectOk(response: ApiResponse, action: string): ApiResponse {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `${action} failed with HTTP ${response.status}: ${response.body.trim()}. ${fixFor(response.status)}`,
    );
  }
  return response;
}

export function listItems<T>(response: ApiResponse, action: string): T[] {
  try {
    const body = JSON.parse(response.body || "{}") as { items?: T[] };
    return body.items ?? [];
  } catch {
    throw new Error(
      `${action} did not return JSON, so the requests cannot be read: check that the API server answers this path with JSON, then the next pass retries`,
    );
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function versionText(item: BackupRequestObject): string {
  const { namespace, name } = item.metadata;
  return `the request ${namespace}/${name} has no resourceVersion, so its status write cannot be checked against the object it read: read the request again, then the next pass serves it`;
}

export function oldestFirst(
  a: BackupRequestObject,
  b: BackupRequestObject,
): number {
  const byTime = (a.metadata.creationTimestamp ?? "").localeCompare(
    b.metadata.creationTimestamp ?? "",
  );
  if (byTime !== 0) {
    return byTime;
  }
  return `${a.metadata.namespace}/${a.metadata.name}`.localeCompare(
    `${b.metadata.namespace}/${b.metadata.name}`,
  );
}

function refuseNamedFields(item: BackupRequestObject): void {
  const { namespace, name } = item.metadata;
  const named = Object.keys(item.spec ?? {});
  if (named.length > 0) {
    throw new Refusal(
      `the request ${namespace}/${name} sets ${named.join(", ")}, but a request names no database or namespace: remove those fields, and the watcher backs up the database that its namespace claims`,
    );
  }
}

export function isOwnRun(item: BackupRequestObject, run: JobSummary): boolean {
  return (
    run.metadata.labels?.[requestLabel] === item.metadata.name &&
    run.metadata.labels?.[runLabel] === item.metadata.namespace
  );
}

function refuseRunning(item: BackupRequestObject, active: JobSummary[]): void {
  const { namespace } = item.metadata;
  const others = active.filter((run) => !isOwnRun(item, run));
  const sameNamespace = others.find(
    (run) => run.metadata.labels?.[runLabel] === namespace,
  );
  if (sameNamespace !== undefined) {
    const holder =
      sameNamespace.metadata.labels?.[requestLabel] ?? "named on no label";
    throw new Refusal(
      `a backup for namespace ${namespace} is already running as the job ${sameNamespace.metadata.name}, started for the request ${holder}: this request is refused, so request again once that run finishes`,
    );
  }
  if (others[0] !== undefined) {
    throw new Refusal(
      `the backup job ${others[0].metadata.name} is active in ${backupJobNamespace}, so a second dump would run beside it: wait for it to finish, then request again`,
    );
  }
}

async function readFixedJob(
  request: ApiRequest,
  item: BackupRequestObject,
): Promise<JobSummary | undefined> {
  const job = jobNameOf(item);
  const response = await request("GET", `${jobsPath}/${job}`);
  if (response.status === 404) {
    return undefined;
  }
  const body = expectOk(response, `reading the backup job ${job}`).body;
  try {
    return JSON.parse(body) as JobSummary;
  } catch {
    throw new Error(
      `reading the backup job ${job} did not return JSON, so this pass cannot tell whether a run holds its name: check that the API server answers the Jobs path with JSON, then the next pass retries the request`,
    );
  }
}

function refuseFixedJob(item: BackupRequestObject, job?: JobSummary): void {
  if (job === undefined || isOwnRun(item, job)) {
    return;
  }
  if (isActive(job)) {
    const holder = job.metadata.labels?.[requestLabel] ?? "named on no label";
    throw new Refusal(
      `the backup job ${job.metadata.name} is running for the request ${holder}, so this request waits: request again once it finishes`,
    );
  }
}

async function recordStatus(
  request: ApiRequest,
  item: BackupRequestObject,
  phase: RequestPhase,
  message: string,
  jobUID?: string,
): Promise<string | undefined> {
  const { namespace, name, resourceVersion } = item.metadata;
  if (resourceVersion === undefined) {
    return versionText(item);
  }
  try {
    expectOk(
      await request(
        "PUT",
        `/apis/${backupRequestGroup}/v1alpha1/namespaces/${namespace}/backuprequests/${name}/status`,
        {
          apiVersion: `${backupRequestGroup}/v1alpha1`,
          kind: "BackupRequest",
          metadata: { name, namespace, resourceVersion },
          status: { phase, message, jobUID },
        },
      ),
      "recording the result on the request status",
    );
    return undefined;
  } catch (error) {
    return errorText(error);
  }
}

async function activeRuns(request: ApiRequest): Promise<JobSummary[]> {
  const jobs = listItems<JobSummary>(
    expectOk(await request("GET", jobsPath), "listing the backup jobs"),
    "listing the backup jobs",
  );
  return jobs.filter(isActive);
}

async function decide(
  options: ServeOptions,
  item: BackupRequestObject,
  active: JobSummary[],
  fixed: JobSummary | undefined,
): Promise<{
  phase: RequestPhase | undefined;
  message: string;
  jobUID?: string | undefined;
}> {
  try {
    refuseNamedFields(item);
    refuseRunning(item, active);
    refuseFixedJob(item, fixed);
    if (item.metadata.resourceVersion === undefined) {
      throw new Error(versionText(item));
    }
    const own = active.concat(fixed ?? []).find((run) => isOwnRun(item, run));
    if (own !== undefined) {
      return {
        phase: "Started",
        message: `the backup job ${jobNameOf(item)} is this request's run, so no second run starts`,
        jobUID: own.metadata.uid,
      };
    }
    const started = await options.start(options.request, item);
    if (started.created && started.uid === undefined) {
      throw new Unrecorded(
        `the backup job ${started.job} was created without a metadata.uid, so no status is written and the next pass reads the request again: check that the Jobs API returns metadata.uid on create`,
      );
    }
    return {
      phase: "Started",
      message: `started the backup job ${started.job}`,
      jobUID: started.uid,
    };
  } catch (error) {
    if (error instanceof Unrecorded) {
      return { phase: undefined, message: errorText(error) };
    }
    return {
      phase: error instanceof Refusal ? "Refused" : "Failed",
      message: errorText(error),
    };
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
    "listing the backup requests",
  );
  const served: ServedRequest[] = [];
  const pending = items
    .filter((item) => item.status?.phase === undefined)
    .sort(oldestFirst);
  for (const item of pending) {
    if (options.signal?.aborted) {
      break;
    }
    const name = `${item.metadata.namespace}/${item.metadata.name}`;
    const active = await activeRuns(options.request);
    const fixed = await readFixedJob(options.request, item);
    const { phase, message, jobUID } = await decide(
      options,
      item,
      active,
      fixed,
    );
    if (phase === undefined) {
      served.push({ request: name, phase: "Unrecorded", message });
      continue;
    }
    const unrecorded = await recordStatus(
      options.request,
      item,
      phase,
      message,
      jobUID,
    );
    served.push(
      unrecorded === undefined
        ? { request: name, phase, message }
        : { request: name, phase: "Unrecorded", message: unrecorded },
    );
  }
  return { served };
}
