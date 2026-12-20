import type { Runner } from "../runtime/index.js";
import { iso, type Got } from "./run-measure-support.js";
import { listRuns } from "./run-measure-window.js";
import { workflowsOf, type WorkflowTotal } from "./run-measure-workflows.js";

const DAY_MS = 86_400_000;
const RATE_CHECK_CALLS = 1;
const REPO = /^[\w.-]+\/[\w.-]+$/;

export interface RunMeasureInput {
  repo: string;
  now: Date;
}

export interface RunMeasure {
  window: { since: string; until: string };
  ghCalls: number;
  listCalls: number;
  runs: number;
  workflows: WorkflowTotal[];
}

export async function measureRuns(
  runner: Runner,
  input: RunMeasureInput,
): Promise<Got<RunMeasure>> {
  if (!REPO.test(input.repo)) {
    return {
      ok: false,
      message: `No repository named "${input.repo}". Pass owner/name, for example corekraft/kore.`,
    };
  }
  const end = input.now.getTime();
  const start = end - DAY_MS;
  const listed = await listRuns(runner, input.repo, { start, end });
  if (!listed.ok) {
    return listed;
  }
  return {
    ok: true,
    value: {
      window: { since: iso(start), until: iso(end) },
      ghCalls: RATE_CHECK_CALLS + listed.value.listCalls,
      listCalls: listed.value.listCalls,
      runs: listed.value.runs.length,
      workflows: workflowsOf(listed.value.runs),
    },
  };
}
