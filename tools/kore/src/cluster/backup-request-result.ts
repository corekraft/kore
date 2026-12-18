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

type Freshness = () => Promise<Record<string, string> | undefined>;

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

function freshnessReader(request: ApiRequest): Freshness {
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
    const outcome = await recordOne(options, item, freshness).catch(
      (error: unknown) =>
        unrecorded(
          item,
          `the result was not recorded, because ${error instanceof Error ? error.message : String(error)}; the next pass reads it again`,
        ),
    );
    if (outcome !== undefined) {
      served.push(outcome);
    }
  }
  return served;
}

function unrecorded(item: BackupRequestObject, reason: string): ServedRequest {
  return {
    request: `${item.metadata.namespace}/${item.metadata.name}`,
    phase: "Unrecorded",
    message: `request ${item.metadata.namespace}/${item.metadata.name}: ${reason}`,
  };
}

async function recordOne(
  options: ResultOptions,
  item: BackupRequestObject,
  freshness: Freshness,
): Promise<ServedRequest | undefined> {
  if (item.metadata.resourceVersion === undefined) {
    return unrecorded(
      item,
      "it has no resourceVersion, so a write could overwrite a newer status: read the request again, then the next pass records its result",
    );
  }
  const job = await readJob(options.request, jobNameOf(item));
  const verdict = await verdictOf(item, job, freshness, options.now());
  if (verdict === undefined) {
    return undefined;
  }
  return writeResult(options.request, item, verdict);
}
