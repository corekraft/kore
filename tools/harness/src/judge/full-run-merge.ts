import type { FileSystem } from "../runtime/index.js";
import type { Check } from "./checks.js";
import { localFlagOn } from "./self-change-flag.js";

export const MERGE_STEP = "Merge origin/main into the branch";

export const MERGE_JOBS = [
  "unit-kore",
  "unit-harness-shard-1",
  "unit-harness-shard-2",
  "unit-harness-merge",
  "static-checks",
] as const;

export const UNSHARDED_MERGE_JOBS = [
  "unit-kore",
  "unit-harness",
  "static-checks",
] as const;

const UNSHARDED_ONLY_JOB = "unit-harness";

const SHARDED_ONLY_JOBS = [
  "unit-harness-shard-1",
  "unit-harness-shard-2",
  "unit-harness-merge",
] as const;

const KORE_SHARD_JOBS: readonly string[] = [
  "unit-kore-shard-1",
  "unit-kore-shard-2",
];

const KORE_MERGE_JOB = "unit-kore";

const STATIC_JOB = "static-checks";

export const MERGED_RESULT_FLAG = "judge-merged-result";

type Row = Record<string, unknown>;

const FIX =
  "Merge origin/main into the branch, push, then dispatch the full run again with `harness queue merge`.";

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function stepsOf(job: Row): Row[] | undefined {
  return Array.isArray(job["steps"]) ? job["steps"].filter(isRow) : undefined;
}

function jobCheck(name: string, jobs: readonly Row[]): Check {
  const job = jobs.find((entry) => entry["name"] === name);
  if (job === undefined) {
    return {
      result: "fail",
      detail: `the full run has no "${name}" job, so its suites did not test the merged result. ${FIX}`,
    };
  }
  const steps = stepsOf(job);
  if (steps === undefined) {
    return {
      result: "missing",
      detail: `the "${name}" job of the full run lists no steps, so "${MERGE_STEP}" cannot be read. Check \`gh auth status\`, then rerun \`harness pr check\`.`,
    };
  }
  const step = steps.find((entry) => entry["name"] === MERGE_STEP);
  if (step === undefined) {
    return {
      result: "fail",
      detail: `the "${name}" job of the full run has no "${MERGE_STEP}" step, so its suites did not test the merged result. ${FIX}`,
    };
  }
  const concluded = text(step["conclusion"]);
  if (concluded === "") {
    return {
      result: "pending",
      detail: `${name}: "${MERGE_STEP}" is not finished`,
    };
  }
  return concluded === "success"
    ? { result: "pass" }
    : {
        result: "fail",
        detail: `${name}: "${MERGE_STEP}" concluded ${concluded}. ${FIX}`,
      };
}

export function mergeCheck(
  jobs: readonly Row[] | undefined,
  unread: string,
): Check {
  if (jobs === undefined) {
    return {
      result: "missing",
      detail: `the merge step cannot be read: ${unread}`,
    };
  }
  const names = jobs.map((job) => text(job["name"]));
  const unsharded = names.includes(UNSHARDED_ONLY_JOB);
  const sharded = SHARDED_ONLY_JOBS.filter((name) => names.includes(name));
  if (unsharded && sharded.length > 0) {
    return {
      result: "fail",
      detail: `the full run mixes the unsharded job "${UNSHARDED_ONLY_JOB}" with the sharded jobs ${sharded.map((name) => `"${name}"`).join(", ")}, so no one layout of full.yml ran. ${FIX}`,
    };
  }
  const harness: readonly string[] = unsharded
    ? [UNSHARDED_ONLY_JOB]
    : SHARDED_ONLY_JOBS;
  const koreSharded = names.some((name) => KORE_SHARD_JOBS.includes(name));
  const kore: readonly string[] = koreSharded
    ? [...KORE_SHARD_JOBS, KORE_MERGE_JOB]
    : [KORE_MERGE_JOB];
  for (const name of [...kore, ...harness, STATIC_JOB]) {
    const check = jobCheck(name, jobs);
    if (check.result !== "pass") {
      return check;
    }
  }
  return { result: "pass" };
}

export function mergedResultGateOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, MERGED_RESULT_FLAG);
}
