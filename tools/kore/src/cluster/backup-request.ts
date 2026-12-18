import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { backupJobNamespace, dailyBackupCronJob } from "./backup-records.js";

export const backupRequestGroup = "backup.kore.dev";
export const runLabel = "kore.dev/backup-namespace";

const requestsPath = `/apis/${backupRequestGroup}/v1alpha1/backuprequests`;
const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;

export type RequestPhase = "Started" | "Failed" | "Refused";

export interface ServedRequest {
  request: string;
  phase: RequestPhase | "Unrecorded";
  message: string;
}

export interface BackupRequestObject {
  metadata: { name: string; namespace: string; resourceVersion?: string };
  spec?: Record<string, unknown>;
  status?: { phase?: string };
}

export type StartRun = (
  request: ApiRequest,
  item: BackupRequestObject,
) => Promise<string>;

export interface ServeOptions {
  request: ApiRequest;
  start: StartRun;
}

interface JobSummary {
  metadata: { name: string; labels?: Record<string, string> };
  status?: { active?: number };
}

export class Refusal extends Error {}

export const requestLabel = "kore.dev/backup-request";

export function jobNameOf(item: BackupRequestObject): string {
  return `${dailyBackupCronJob}-request-${item.metadata.namespace}`;
}

export function expectOk(response: ApiResponse, action: string): ApiResponse {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `${action} failed with HTTP ${response.status}: ${response.body.trim()}`,
    );
  }
  return response;
}

export function listItems<T>(response: ApiResponse): T[] {
  const body = JSON.parse(response.body || "{}") as { items?: T[] };
  return body.items ?? [];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

function refuseRunning(item: BackupRequestObject, active: JobSummary[]): void {
  const { namespace, name } = item.metadata;
  const others = active.filter(
    (run) => run.metadata.labels?.[requestLabel] !== name,
  );
  const own = others.find(
    (run) => run.metadata.labels?.[runLabel] === namespace,
  );
  if (own !== undefined) {
    throw new Refusal(
      `a backup for namespace ${namespace} is running as the job ${own.metadata.name}; its result is recorded in that job's request, so request again once it finishes`,
    );
  }
  if (others[0] !== undefined) {
    throw new Refusal(
      `the backup job ${others[0].metadata.name} is active in ${backupJobNamespace}, so a second dump would run beside it: wait for it to finish, then request again`,
    );
  }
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

async function activeRuns(request: ApiRequest): Promise<JobSummary[]> {
  const jobs = listItems<JobSummary>(
    expectOk(await request("GET", jobsPath), "listing the backup jobs"),
  );
  return jobs.filter((run) => (run.status?.active ?? 0) > 0);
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
    const active = await activeRuns(options.request);
    let phase: RequestPhase;
    let message: string;
    try {
      refuseNamedFields(item);
      refuseRunning(item, active);
      const job = await options.start(options.request, item);
      phase = "Started";
      message = `started the backup job ${job}`;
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
