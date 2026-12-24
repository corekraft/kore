import type { Runner } from "../runtime/index.js";
import type { Check, GatherTarget, PrView } from "./checks.js";

export type FullRunTarget = Omit<GatherTarget, "trust">;
import {
  FULL_JOB,
  FULL_WORKFLOW,
  fullRunListArgs,
  ghCause,
  rerun,
  typed,
  viewArgs,
} from "./full-run-args.js";
import { arrayOf, isRow, recordOf, text, type Row } from "./json-rows.js";

export interface FullRun {
  check: Check;
  jobs?: readonly Row[];
}

export async function fullRunOf(
  runner: Runner,
  root: string,
  target: FullRunTarget,
  view: PrView,
): Promise<FullRun> {
  if (target.runs !== undefined) {
    return ownRunCheck(runner, root, target, view, target.runs);
  }
  const { repo, pr } = target;
  const listed = await runner.run("gh", fullRunListArgs(repo), { cwd: root });
  if (listed.code !== 0) {
    return {
      check: {
        result: "missing",
        detail: `gh run list failed: ${ghCause(listed.stderr)}. Check \`gh auth status\`, ${rerun(pr)}`,
      },
    };
  }
  const rows = arrayOf(listed.stdout);
  if (rows === undefined) {
    return {
      check: {
        result: "missing",
        detail: `gh run list returned unreadable output, not a JSON list: ${ghCause(listed.stderr)}. Run ${typed(fullRunListArgs(repo))} by hand to see what it printed, ${rerun(pr)}`,
      },
    };
  }
  return ownRunCheck(runner, root, target, view, rows);
}

export async function coverage(
  runner: Runner,
  root: string,
  target: FullRunTarget,
  view: PrView,
): Promise<Check> {
  return (await fullRunOf(runner, root, target, view)).check;
}

async function ownRunCheck(
  runner: Runner,
  root: string,
  target: FullRunTarget,
  view: PrView,
  rows: readonly unknown[],
): Promise<FullRun> {
  const own = rows
    .filter(isRow)
    .find((row) => text(row["headSha"]) === view.headSha);
  if (own === undefined || typeof own["databaseId"] !== "number") {
    return {
      check: {
        result: "missing",
        detail: `no full run for ${view.headSha.slice(0, 7)}: land it through harness queue merge, which dispatches ${FULL_WORKFLOW}'s ${FULL_JOB} job for the head`,
      },
    };
  }
  return fullJobCheck(runner, root, target, own["databaseId"]);
}

async function fullJobCheck(
  runner: Runner,
  root: string,
  target: FullRunTarget,
  run: number,
): Promise<FullRun> {
  const { repo, pr } = target;
  const done = await runner.run("gh", viewArgs(repo, run), { cwd: root });
  if (done.code !== 0) {
    return {
      check: {
        result: "missing",
        detail: `gh run view ${run} failed: ${ghCause(done.stderr)}. Check \`gh auth status\`, ${rerun(pr)}`,
      },
    };
  }
  const view = recordOf(done.stdout);
  if (view === undefined) {
    return {
      check: {
        result: "missing",
        detail: `gh run view ${run} returned unreadable output, not a JSON object: ${ghCause(done.stderr)}. Run ${typed(viewArgs(repo, run))} by hand to see what it printed, ${rerun(pr)}`,
      },
    };
  }
  const jobs = Array.isArray(view["jobs"]) ? view["jobs"].filter(isRow) : [];
  return { check: fullJobResult(run, jobs), jobs };
}

function fullJobResult(run: number, jobs: readonly Row[]): Check {
  const full = jobs.find((entry) => entry["name"] === FULL_JOB);
  if (full === undefined) {
    return {
      result: "missing",
      detail: `no "${FULL_JOB}" job in run ${run}, so that run did not run the full suites: land it through \`harness queue merge\`, which dispatches ${FULL_WORKFLOW}'s ${FULL_JOB} job for the head`,
    };
  }
  const concluded = text(full["conclusion"]);
  if (concluded === "") {
    return { result: "pending", detail: `${FULL_JOB}: not finished` };
  }
  return concluded === "success"
    ? { result: "pass" }
    : { result: "fail", detail: `${FULL_JOB}: ${concluded}` };
}
