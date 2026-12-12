import type { FileSystem } from "../runtime/index.js";
import type { Check } from "./checks.js";
import { localFlagOn } from "./self-change-flag.js";

export const MERGE_STEP = "Merge origin/main into the branch";

export const MERGE_JOBS = [
  "unit-kore",
  "unit-harness",
  "static-checks",
] as const;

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
  for (const name of MERGE_JOBS) {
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
