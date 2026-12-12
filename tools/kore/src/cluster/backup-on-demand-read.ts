import { CommandError, type Runner } from "../runtime/index.js";
import {
  backupJobNamespace,
  dailyBackupCronJob,
  freshnessConfigMap,
  freshnessNamespace,
  type FreshnessRecord,
} from "./backup-records.js";

export interface JobState {
  state: "running" | "complete" | "failed";
  reason: string;
}

export function errorText(error: unknown): string {
  if (error instanceof CommandError) {
    return error.result.stderr.trim() || error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export async function kubectl(
  runner: Runner,
  context: string,
  args: readonly string[],
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    ["--context", context, ...args],
    { capture: true },
  );
  return stdout;
}

function parseJson<T>(text: string, command: string): T {
  try {
    return JSON.parse(text || "{}") as T;
  } catch (error) {
    throw new Error(
      `the output of \`${command}\` is not JSON: ${errorText(error)}. Run that command by hand to see what it printed; it must print one JSON object`,
    );
  }
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof CommandError &&
    /NotFound|not found/.test(error.result.stderr)
  );
}

function isBackupRecord(value: unknown): value is FreshnessRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fields = value as Record<string, unknown>;
  return (
    typeof fields["database"] === "string" &&
    typeof fields["manifestDigest"] === "string" &&
    typeof fields["sizeBytes"] === "number" &&
    typeof fields["time"] === "string"
  );
}

function parseRecord(database: string, text: string): FreshnessRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  if (!isBackupRecord(parsed) || parsed.database !== database) {
    throw new Error(
      `the freshness record of ${database} in ${freshnessNamespace}/${freshnessConfigMap} is not a backup record: it must be a JSON object with database, manifestDigest, sizeBytes and time`,
    );
  }
  return parsed;
}

export async function refuseActiveDump(
  runner: Runner,
  context: string,
): Promise<void> {
  let stdout: string;
  try {
    stdout = await kubectl(runner, context, [
      "get",
      "jobs",
      "-n",
      backupJobNamespace,
      "-o",
      "json",
    ]);
  } catch (error) {
    throw new Error(
      `could not read the backup jobs in ${context}: ${errorText(error)}. Check the cluster with kubectl --context ${context} cluster-info`,
    );
  }
  const items =
    parseJson<{
      items?: { metadata?: { name?: string }; status?: { active?: number } }[];
    }>(
      stdout,
      `kubectl --context ${context} get jobs -n ${backupJobNamespace} -o json`,
    ).items ?? [];
  const active = items.find(
    (item) =>
      (item.metadata?.name ?? "").startsWith(`${dailyBackupCronJob}-`) &&
      (item.status?.active ?? 0) > 0,
  );
  if (active !== undefined) {
    throw new Error(
      `the backup job ${active.metadata?.name ?? ""} is active in ${backupJobNamespace}, so a second dump would run beside it: wait for it to finish, then run kore data backup again`,
    );
  }
}

export async function readFreshness(
  runner: Runner,
  context: string,
): Promise<Map<string, FreshnessRecord>> {
  let stdout: string;
  try {
    stdout = await kubectl(runner, context, [
      "get",
      "configmap",
      freshnessConfigMap,
      "-n",
      freshnessNamespace,
      "-o",
      "json",
    ]);
  } catch (error) {
    if (isMissing(error)) {
      return new Map();
    }
    throw new Error(
      `could not read the freshness record in ${context}: ${errorText(error)}. Check the cluster with kubectl --context ${context} cluster-info`,
    );
  }
  const data =
    parseJson<{ data?: Record<string, string> }>(
      stdout,
      `kubectl --context ${context} get configmap ${freshnessConfigMap} -n ${freshnessNamespace} -o json`,
    ).data ?? {};
  return new Map(
    Object.entries(data).map(([database, text]) => [
      database,
      parseRecord(database, text),
    ]),
  );
}

export async function readJobState(
  runner: Runner,
  context: string,
  job: string,
): Promise<JobState> {
  let stdout: string;
  try {
    stdout = await kubectl(runner, context, [
      "get",
      "job",
      job,
      "-n",
      backupJobNamespace,
      "-o",
      "json",
    ]);
  } catch (error) {
    throw new Error(
      `could not read the backup job ${job} in ${context}: ${errorText(error)}. Check the job with kubectl --context ${context} get job ${job} -n ${backupJobNamespace}`,
    );
  }
  const conditions =
    parseJson<{
      status?: {
        conditions?: { type?: string; status?: string; reason?: string }[];
      };
    }>(
      stdout,
      `kubectl --context ${context} get job ${job} -n ${backupJobNamespace} -o json`,
    ).status?.conditions ?? [];
  const failed = conditions.find(
    (condition) => condition.type === "Failed" && condition.status === "True",
  );
  if (failed !== undefined) {
    return {
      state: "failed",
      reason: failed.reason ?? "no reason was recorded",
    };
  }
  const complete = conditions.some(
    (condition) => condition.type === "Complete" && condition.status === "True",
  );
  return { state: complete ? "complete" : "running", reason: "" };
}
