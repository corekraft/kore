import type { Runner } from "../runtime/index.js";
import { ghJson } from "../ledger/index.js";
import {
  field,
  records,
  workflowsOf,
  type Raw,
  type WorkflowTotal,
} from "./run-measure-support.js";

const DAY_MS = 86_400_000;
const MIN_SPAN_MS = 60_000;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const CORE_RESERVE = 1500;
const LIST_CAP = 50;
const PAGE = 100;
const NEAR_CAP = 900;
const LISTING_CAP = 1000;

export interface RunMeasureDeps {
  runner: Runner;
}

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

type Got<T> = { ok: true; value: T } | { ok: false; message: string };

interface Budget {
  lists: number;
}

const iso = (ms: number): string =>
  new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

async function read(
  runner: Runner,
  what: string,
  args: string[],
): Promise<Got<unknown>> {
  const value = await ghJson(runner, what, args);
  return typeof value === "string"
    ? { ok: false, message: value }
    : { ok: true, value };
}

async function coreRemaining(runner: Runner): Promise<Got<number>> {
  const got = await read(runner, "api rate_limit", ["api", "rate_limit"]);
  if (!got.ok) {
    return got;
  }
  const remaining = field(
    field(field(got.value, "resources"), "core"),
    "remaining",
  );
  return typeof remaining === "number"
    ? { ok: true, value: remaining }
    : {
        ok: false,
        message:
          "gh api rate_limit did not print the core requests left; the gh version may have changed its output.",
      };
}

async function listPage(
  runner: Runner,
  repo: string,
  window: { start: number; end: number; page: number },
  budget: Budget,
): Promise<Got<{ total: number; runs: Raw[] }>> {
  if (budget.lists >= LIST_CAP) {
    return {
      ok: false,
      message: `This read needs more than ${LIST_CAP} list calls: the runs of the last 24 hours fill more windows than the cap allows. Rerun later, or raise LIST_CAP in run-measure.ts.`,
    };
  }
  budget.lists += 1;
  const query = new URLSearchParams({
    event: "pull_request",
    status: "completed",
    created: `${iso(window.start)}..${iso(window.end)}`,
    per_page: String(PAGE),
    page: String(window.page),
  });
  const got = await read(runner, "api actions runs", [
    "api",
    `repos/${repo}/actions/runs?${query}`,
  ]);
  if (!got.ok) {
    return got;
  }
  return {
    ok: true,
    value: {
      total: Number(field(got.value, "total_count")) || 0,
      runs: records(field(got.value, "workflow_runs")),
    },
  };
}

async function windowRuns(
  runner: Runner,
  repo: string,
  window: { start: number; end: number },
  budget: Budget,
): Promise<Got<Raw[]>> {
  const first = await listPage(runner, repo, { ...window, page: 1 }, budget);
  if (!first.ok) {
    return first;
  }
  const { total } = first.value;
  if (total >= NEAR_CAP && window.end - window.start > MIN_SPAN_MS) {
    const mid =
      window.start + Math.floor((window.end - window.start) / 2000) * 1000;
    const left = await windowRuns(
      runner,
      repo,
      { start: window.start, end: mid },
      budget,
    );
    if (!left.ok) {
      return left;
    }
    const right = await windowRuns(
      runner,
      repo,
      { start: mid, end: window.end },
      budget,
    );
    if (!right.ok) {
      return right;
    }
    return { ok: true, value: [...left.value, ...right.value] };
  }
  if (total > LISTING_CAP) {
    return {
      ok: false,
      message: `A window of one minute still lists ${total} runs, more than the ${LISTING_CAP} GitHub lists. Rerun later, when fewer runs fall in the last 24 hours.`,
    };
  }
  const listed = [...first.value.runs];
  for (let page = 2; page <= Math.ceil(total / PAGE); page++) {
    const next = await listPage(runner, repo, { ...window, page }, budget);
    if (!next.ok) {
      return next;
    }
    listed.push(...next.value.runs);
  }
  if (listed.length < total) {
    return {
      ok: false,
      message: `gh api actions runs reports ${total} runs in a window but its pages hold ${listed.length}, so some may be missing. Rerun the measure once the listing settles.`,
    };
  }
  return { ok: true, value: listed };
}

export async function measureRuns(
  deps: RunMeasureDeps,
  input: RunMeasureInput,
): Promise<RunMeasure | string> {
  if (!REPO.test(input.repo)) {
    return `No repository named "${input.repo}". Pass owner/name, for example corekraft/kore.`;
  }
  const remaining = await coreRemaining(deps.runner);
  if (!remaining.ok) {
    return remaining.message;
  }
  if (remaining.value - LIST_CAP < CORE_RESERVE) {
    return `This read makes at most ${LIST_CAP} list calls, but GitHub has ${remaining.value} core requests left, and that would leave fewer than the ${CORE_RESERVE} kept for the other sessions on this login. Rerun after the limit resets (gh api rate_limit shows the reset time).`;
  }
  const budget: Budget = { lists: 0 };
  const end = input.now.getTime();
  const start = end - DAY_MS;
  const listed = await windowRuns(
    deps.runner,
    input.repo,
    { start, end },
    budget,
  );
  if (!listed.ok) {
    return listed.message;
  }
  const runs = [
    ...new Map(listed.value.map((run) => [Number(run["id"]), run])).values(),
  ];
  return {
    window: { since: iso(start), until: iso(end) },
    ghCalls: 1 + budget.lists,
    listCalls: budget.lists,
    runs: runs.length,
    workflows: workflowsOf(runs),
  };
}
