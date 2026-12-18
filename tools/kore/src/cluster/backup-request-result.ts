import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  backupJobNamespace,
  freshnessConfigMap,
  freshnessNamespace,
} from "./backup-records.js";
import {
  type BackupRequestObject,
  backupRequestGroup,
  expectOk,
  jobNameOf,
  listItems,
  oldestFirst,
  requestsPath,
  type ServedRequest,
} from "./backup-request.js";
import {
  type ResultJob,
  type Verdict,
  verdictOf,
} from "./backup-request-result-rules.js";

export interface ResultOptions {
  request: ApiRequest;
  now: () => Date;
}

const jobsPath = `/apis/batch/v1/namespaces/${backupJobNamespace}/jobs`;
const freshnessPath = `/api/v1/namespaces/${freshnessNamespace}/configmaps/${freshnessConfigMap}`;

function parseBody<T>(response: ApiResponse, action: string): T {
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new Error(
      `${action} did not return JSON, so the result cannot be read: check that the API server answers this path with JSON, then the next pass retries`,
    );
  }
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
      return parseBody<{ data?: Record<string, string> }>(
        expectOk(response, "reading the freshness record ConfigMap"),
        "reading the freshness record ConfigMap",
      ).data;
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
