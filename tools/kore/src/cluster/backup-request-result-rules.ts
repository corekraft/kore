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

type Freshness = () => Promise<Record<string, string> | undefined>;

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

function failed(message: string): Verdict {
  return { phase: "Failed", message };
}

function claimedCluster(
  job: ResultJob,
  namespace: string,
): { cluster: string } | { problem: string } {
  const name = job.metadata.name;
  const args = job.spec?.template?.spec?.containers?.[0]?.args ?? [];
  const index = args.indexOf("--databases");
  if (index === -1) {
    return {
      problem: `the backup job ${name} names no --databases argument, so the result is unknown: re-apply the platform config that ships it`,
    };
  }
  const entries = parseOrUndefined<{ namespace?: string; cluster?: string }[]>(
    args[index + 1] ?? "[]",
  );
  if (entries === undefined) {
    return {
      problem: `the --databases argument of backup job ${name} is not JSON, so the result is unknown: re-apply the platform config that ships it`,
    };
  }
  const cluster = entries.find(
    (entry) => entry.namespace === namespace,
  )?.cluster;
  if (cluster === undefined) {
    return {
      problem: `the backup job ${name} names no database for ${namespace}, so the result is unknown: re-apply the platform config that ships it`,
    };
  }
  return { cluster };
}

async function completedVerdict(
  item: BackupRequestObject,
  job: ResultJob,
  cluster: string,
  freshness: Freshness,
  now: Date,
): Promise<Verdict | undefined> {
  const name = jobNameOf(item);
  const completion = job.status?.completionTime;
  if (completion === undefined) {
    return failed(
      `the backup job ${name} is complete but has no completion time, so the result is unknown: start the request again`,
    );
  }
  const text = (await freshness())?.[cluster];
  const record =
    text === undefined ? {} : parseOrUndefined<{ time?: string }>(text);
  if (record === undefined) {
    return failed(
      `the freshness record for ${cluster} is not JSON, so the result is unknown: delete that record so the next backup writes it again`,
    );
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
    return failed(
      `the backup job ${name} completed, but no manifest was recorded for ${cluster} within 1800 seconds`,
    );
  }
  return undefined;
}

export async function verdictOf(
  item: BackupRequestObject,
  job: ResultJob | undefined,
  freshness: Freshness,
  now: Date,
): Promise<Verdict | undefined> {
  const name = jobNameOf(item);
  if (job === undefined) {
    return failed(
      `the backup job ${name} is missing, so the result is unknown: start the request again once the pass can read the Jobs`,
    );
  }
  const holder = job.metadata.labels?.[requestLabel];
  if (holder !== item.metadata.name) {
    return failed(
      `the backup job ${name} belongs to the request ${holder ?? "named on no label"}, not this one, so the result is unknown: request again`,
    );
  }
  const broken = conditionTrue(job, "Failed");
  if (broken !== undefined) {
    return failed(
      `the backup job ${name} failed with the reason ${broken.reason ?? "no reason given"}`,
    );
  }
  if (conditionTrue(job, "Complete") === undefined) {
    return undefined;
  }
  const claim = claimedCluster(job, item.metadata.namespace);
  if ("problem" in claim) {
    return failed(claim.problem);
  }
  return completedVerdict(item, job, claim.cluster, freshness, now);
}
