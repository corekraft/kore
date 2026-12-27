import type { Runner } from "../runtime/index.js";
import { ghJson } from "../ledger/index.js";
import {
  field,
  iso,
  records,
  type Got,
  type Raw,
} from "./run-measure-support.js";

export const LIST_CAP = 50;
const CORE_RESERVE = 1500;
const MIN_SPAN_MS = 60_000;
const NEAR_CAP = 900;
const LISTING_CAP = 1000;
const PAGE = 100;

export interface Window {
  start: number;
  end: number;
}

export interface ListedRuns {
  runs: Raw[];
  listCalls: number;
}

interface Budget {
  lists: number;
  cap: number;
}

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

export async function checkRoom(
  runner: Runner,
  cap: number,
  what = "list calls",
): Promise<Got<void>> {
  const got = await read(runner, "api rate_limit", ["api", "rate_limit"]);
  if (!got.ok) {
    return got;
  }
  const core = field(field(got.value, "resources"), "core");
  const remaining = field(core, "remaining");
  if (typeof remaining !== "number") {
    return {
      ok: false,
      message:
        "gh api rate_limit did not print the core requests left; the gh version may have changed its output.",
    };
  }
  if (remaining - cap < CORE_RESERVE) {
    return {
      ok: false,
      message: `This read makes at most ${cap} ${what}, but GitHub has ${remaining} core requests left, and that would leave fewer than the ${CORE_RESERVE} kept for the other sessions on this login. Rerun after the limit resets (gh api rate_limit shows the reset time).`,
    };
  }
  return { ok: true, value: undefined };
}

async function listPage(
  runner: Runner,
  repo: string,
  window: Window,
  page: number,
  budget: Budget,
): Promise<Got<{ total: number; runs: Raw[] }>> {
  if (budget.lists >= budget.cap) {
    return {
      ok: false,
      message: `This read needs more than ${budget.cap} list calls: the runs of this window fill more windows than the cap allows. Rerun later, or raise LIST_CAP in run-measure-window.ts.`,
    };
  }
  budget.lists += 1;
  const query = new URLSearchParams({
    event: "pull_request",
    status: "completed",
    created: `${iso(window.start)}..${iso(window.end)}`,
    per_page: String(PAGE),
    page: String(page),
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
  window: Window,
  budget: Budget,
): Promise<Got<Raw[]>> {
  const first = await listPage(runner, repo, window, 1, budget);
  if (!first.ok) {
    return first;
  }
  const { total } = first.value;
  if (total >= NEAR_CAP && window.end - window.start > MIN_SPAN_MS) {
    const half = Math.floor((window.end - window.start) / 2000) * 1000;
    const mid = window.start + half;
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
      message: `A window of one minute still lists ${total} runs, more than the ${LISTING_CAP} GitHub lists. Rerun later, when fewer runs fall in the window.`,
    };
  }
  return pagesOf(runner, repo, window, first.value, budget);
}

async function pagesOf(
  runner: Runner,
  repo: string,
  window: Window,
  first: { total: number; runs: Raw[] },
  budget: Budget,
): Promise<Got<Raw[]>> {
  const listed = [...first.runs];
  for (let page = 2; page <= Math.ceil(first.total / PAGE); page++) {
    const next = await listPage(runner, repo, window, page, budget);
    if (!next.ok) {
      return next;
    }
    listed.push(...next.value.runs);
  }
  if (listed.length < first.total) {
    return {
      ok: false,
      message: `gh api actions runs reports ${first.total} runs in a window but its pages hold ${listed.length}, so some may be missing. Rerun the measure once the listing settles.`,
    };
  }
  return { ok: true, value: listed };
}

export async function listRuns(
  runner: Runner,
  repo: string,
  window: Window,
  options: { cap?: number } = {},
): Promise<Got<ListedRuns>> {
  const cap = options.cap ?? LIST_CAP;
  const room = await checkRoom(runner, cap);
  if (!room.ok) {
    return room;
  }
  const budget: Budget = { lists: 0, cap };
  const listed = await windowRuns(runner, repo, window, budget);
  if (!listed.ok) {
    return listed;
  }
  const runs = [
    ...new Map(listed.value.map((run) => [Number(run["id"]), run])).values(),
  ];
  return { ok: true, value: { runs, listCalls: budget.lists } };
}
