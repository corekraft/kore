import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  backupJobNamespace,
  freshnessConfigMap,
  freshnessNamespace,
} from "./backup-records.js";
import {
  backupRequestGroup,
  type BackupRequestObject,
  expectOk,
  jobNameOf,
  listItems,
  oldestFirst,
  requestLabel,
  requestsPath,
  type RequestPhase,
  type ServedRequest,
} from "./backup-request.js";

export interface ResultOptions {
  request: ApiRequest;
  now: () => Date;
}

interface ResultJob {
  metadata: {
    name: string;
    creationTimestamp?: string;
    labels?: Record<string, string>;
  };
  spec?: { template?: { spec?: { containers?: { args?: string[] }[] } } };
  status?: {
    conditions?: {
      type: string;
      status: string;
      reason?: string;
      lastTransitionTime?: string;
    }[];
    completionTime?: string;
  };
}

interface Verdict {
  phase: Exclude<RequestPhase, "Started" | "Refused">;
  message: string;
}

const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const freshnessPath = `/api/v1/namespaces/${freshnessNamespace}/configmaps/${freshnessConfigMap}`;
const manifestWaitMilliseconds = 1800 * 1000;

function parseBody<T>(response: ApiResponse, action: string): T {
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new Error(
      `${action} did not return JSON, so the result cannot be read: check that the API server answers this path with JSON, then the next pass retries`,
    );
  }
}

function condition(job: ResultJob, type: string) {
  return (job.status?.conditions ?? []).find(
    (entry) => entry.type === type && entry.status === "True",
  );
}

function claimedCluster(job: ResultJob, namespace: string): string | undefined {
  const args = job.spec?.template?.spec?.containers?.[0]?.args ?? [];
  const index = args.indexOf("--databases");
  if (index === -1) {
    return undefined;
  }
  const entries = JSON.parse(args[index + 1] ?? "[]") as {
    namespace?: string;
    cluster?: string;
  }[];
  return entries.find((entry) => entry.namespace === namespace)?.cluster;
}

function recordOf(
  data: Record<string, string> | undefined,
  cluster: string,
): { time?: string } | undefined {
  const text = data?.[cluster];
  return text === undefined
    ? undefined
    : (JSON.parse(text) as { time?: string });
}

async function verdictOf(
  item: BackupRequestObject,
  job: ResultJob | undefined,
  freshness: () => Promise<Record<string, string> | undefined>,
  now: Date,
): Promise<Verdict | undefined> {
  const name = jobNameOf(item);
  if (job === undefined) {
    return {
      phase: "Failed",
      message: `the backup job ${name} is missing, so the result is unknown: start the request again once the pass can read the Jobs`,
    };
  }
  const holder = job.metadata.labels?.[requestLabel];
  if (holder !== item.metadata.name) {
    return {
      phase: "Failed",
      message: `the backup job ${name} belongs to the request ${holder ?? "named on no label"}, not this one, so the result is unknown: request again`,
    };
  }
  const failed = condition(job, "Failed");
  if (failed !== undefined) {
    return {
      phase: "Failed",
      message: `the backup job ${name} failed with the reason ${failed.reason ?? "no reason given"}`,
    };
  }
  if (condition(job, "Complete") === undefined) {
    return undefined;
  }
  const completion = job.status?.completionTime;
  const cluster = claimedCluster(job, item.metadata.namespace);
  if (cluster === undefined || completion === undefined) {
    return {
      phase: "Failed",
      message: `the backup job ${name} names no database for ${item.metadata.namespace}, so the result is unknown: apply the platform config that ships it`,
    };
  }
  const record = recordOf(await freshness(), cluster);
  if (
    record?.time !== undefined &&
    Date.parse(record.time) > Date.parse(job.metadata.creationTimestamp ?? "")
  ) {
    return {
      phase: "Succeeded",
      message: `the backup job ${name} completed and wrote a new freshness record for ${cluster}`,
    };
  }
  if (now.getTime() - Date.parse(completion) >= manifestWaitMilliseconds) {
    return {
      phase: "Failed",
      message: `the backup job ${name} completed, but no manifest was recorded for ${cluster} within 1800 seconds`,
    };
  }
  return undefined;
}

async function readJob(
  request: ApiRequest,
  name: string,
): Promise<ResultJob | undefined> {
  const response = await request("GET", `${jobsPath}/${name}`);
  if (response.status === 404) {
    return undefined;
  }
  return parseBody<ResultJob>(
    expectOk(response, `reading the backup job ${name}`),
    `reading the backup job ${name}`,
  );
}

function freshnessReader(
  request: ApiRequest,
): () => Promise<Record<string, string> | undefined> {
  let cached: Promise<Record<string, string> | undefined> | undefined;
  return () => {
    cached ??= request("GET", freshnessPath).then((response) => {
      if (response.status === 404) {
        return undefined;
      }
      const map = parseBody<{ data?: Record<string, string> }>(
        expectOk(response, "reading the freshness record ConfigMap"),
        "reading the freshness record ConfigMap",
      );
      return map.data;
    });
    return cached;
  };
}

async function writeResult(
  request: ApiRequest,
  item: BackupRequestObject,
  verdict: Verdict,
): Promise<ServedRequest | undefined> {
  const { namespace, name, resourceVersion } = item.metadata;
  if (resourceVersion === undefined) {
    return undefined;
  }
  const response = await request(
    "PUT",
    `/apis/${backupRequestGroup}/v1alpha1/namespaces/${namespace}/backuprequests/${name}/status`,
    {
      apiVersion: "backup.kore.dev/v1alpha1",
      kind: "BackupRequest",
      metadata: { name, namespace, resourceVersion },
      status: verdict,
    },
  );
  if (response.status === 409) {
    return undefined;
  }
  expectOk(response, "recording the result on the request status");
  return {
    request: `${namespace}/${name}`,
    phase: verdict.phase,
    message: verdict.message,
  };
}

export async function recordRequestResults(
  options: ResultOptions,
): Promise<ServedRequest[]> {
  const listing = expectOk(
    await options.request("GET", requestsPath),
    "listing the backup requests",
  );
  const started = listItems<BackupRequestObject>(
    listing,
    "listing the backup requests",
  )
    .filter((item) => item.status?.phase === "Started")
    .sort(oldestFirst);
  const freshness = freshnessReader(options.request);
  const served: ServedRequest[] = [];
  for (const item of started) {
    const job = await readJob(options.request, jobNameOf(item));
    const verdict = await verdictOf(item, job, freshness, options.now());
    if (verdict === undefined) {
      continue;
    }
    const written = await writeResult(options.request, item, verdict);
    if (written !== undefined) {
      served.push(written);
    }
  }
  return served;
}
