import {
  type BackupRequestObject,
  jobNameOf,
  requestLabel,
} from "./backup-request.js";

export interface ResultJob {
  metadata: {
    name: string;
    creationTimestamp?: string;
    labels?: Record<string, string>;
  };
  spec?: { template?: { spec?: { containers?: { args?: string[] }[] } } };
  status?: {
    conditions?: { type: string; status: string; reason?: string }[];
    active?: number;
    completionTime?: string;
  };
}

export interface Verdict {
  phase: "Succeeded" | "Failed";
  message: string;
}

const manifestWaitMilliseconds = 1800 * 1000;

function conditionTrue(job: ResultJob, type: string) {
  return (job.status?.conditions ?? []).find(
    (entry) => entry.type === type && entry.status === "True",
  );
}

function parseOrUndefined<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

function claimedCluster(job: ResultJob, namespace: string): string | undefined {
  const args = job.spec?.template?.spec?.containers?.[0]?.args ?? [];
  const index = args.indexOf("--databases");
  if (index === -1) {
    return undefined;
  }
  const entries = parseOrUndefined<{ namespace?: string; cluster?: string }[]>(
    args[index + 1] ?? "[]",
  );
  return entries?.find((entry) => entry.namespace === namespace)?.cluster;
}

export async function verdictOf(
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
  const failed = conditionTrue(job, "Failed");
  if (failed !== undefined) {
    return {
      phase: "Failed",
      message: `the backup job ${name} failed with the reason ${failed.reason ?? "no reason given"}`,
    };
  }
  if (conditionTrue(job, "Complete") === undefined) {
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
  const text = (await freshness())?.[cluster];
  const record =
    text === undefined ? {} : parseOrUndefined<{ time?: string }>(text);
  if (record === undefined) {
    return {
      phase: "Failed",
      message: `the freshness record for ${cluster} is not JSON, so the result is unknown: delete that record so the next backup writes it again`,
    };
  }
  if (
    record.time !== undefined &&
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
