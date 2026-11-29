// The CI outcome signals of one stretch of a signals poll's window: how GitHub's own workflow runs
// concluded (first attempts of runs GitHub started), and which commits landed on main as reverts.
// Only numbers, conclusions and times are kept: never a title, body or message.
import type { Runner } from "../runtime/index.js";
import { asRecord, count, json, pages, when, type Raw } from "./github-gh.js";
import type { EventInput } from "./schema.js";

const WORKFLOWS = [
  // Only runs GitHub starts itself: a run an agent dispatches by hand is not counted.
  { file: "check.yml", kind: "ci.main", branch: "main", event: "push" },
  { file: "nightly.yml", kind: "ci.nightly", event: "schedule" },
] as const;

type Workflow = (typeof WORKFLOWS)[number];

/** The runs the runs API lists in one page: the most it returns. */
const RUN_PAGE = 100;
/** The most runs GitHub lists for one filtered listing: it returns no run past this, so a window that holds more is refused. */
const LISTING_CAP = 1000;
/** A workflow's runs are read this many pages deep, newest first, which reaches LISTING_CAP. */
const MAX_RUN_PAGES = LISTING_CAP / RUN_PAGE;

/** Success is a pass; every other conclusion (failure, timed out, cancelled, never started) counts against. */
function outcomeOf(conclusion: unknown): "success" | "failure" | undefined {
  if (typeof conclusion !== "string" || conclusion === "") {
    return undefined;
  }
  return conclusion === "success" ? "success" : "failure";
}

export interface Stretch {
  have: Set<string>;
  /** Where to start: --since, else a day before the latest recorded signal. */
  since?: string;
  /** Where to stop, for one closed day of a catch-up; unset reads to now. */
  until?: string;
}

/** A run's first attempt: a re-run keeps its id, so the later conclusion hides a failure. */
async function firstAttempt(
  runner: Runner,
  repo: string,
  id: number,
): Promise<{ conclusion: unknown; at: unknown } | string> {
  const got = await json(runner, "api run attempt", [
    "api",
    `repos/${repo}/actions/runs/${id}/attempts/1`,
  ]);
  const raw = asRecord(got);
  return typeof got === "string"
    ? got
    : { conclusion: raw["conclusion"], at: raw["updated_at"] };
}

/** One page of a workflow's completed runs created since `since`, newest first: its runs, and the total the listing counts. */
async function runsPage(
  runner: Runner,
  repo: string,
  workflow: Workflow,
  window: Omit<Stretch, "have">,
  page: number,
): Promise<{ runs: Raw[]; total: number | undefined } | string> {
  const { since, until } = window;
  const query = new URLSearchParams({
    per_page: String(RUN_PAGE),
    page: String(page),
    status: "completed",
    event: workflow.event,
    ...("branch" in workflow ? { branch: workflow.branch } : {}),
    ...(since === undefined
      ? {}
      : { created: until === undefined ? `>=${since}` : `${since}..${until}` }),
  });
  const got = await json(runner, `${workflow.file} runs`, [
    "api",
    `repos/${repo}/actions/workflows/${workflow.file}/runs?${query}`,
  ]);
  if (typeof got === "string") {
    return got;
  }
  const answer = asRecord(got);
  const listing = answer["workflow_runs"];
  if (!Array.isArray(listing)) {
    return `gh ${workflow.file} runs did not print a run list; the gh version may have changed its output.`;
  }
  return {
    runs: listing.map(asRecord),
    total: count(answer["total_count"]),
  };
}

/**
 * Every completed run of a workflow in the window, newest first, or the message of what failed.
 * A listing that reports more runs than its pages hold, or more than MAX_RUN_PAGES
 * reach, is refused: some runs would be missing.
 */
async function workflowRuns(
  runner: Runner,
  repo: string,
  workflow: Workflow,
  window: Omit<Stretch, "have">,
): Promise<Raw[] | string> {
  const all: Raw[] = [];
  for (let page = 1; page <= MAX_RUN_PAGES; page++) {
    const got = await runsPage(runner, repo, workflow, window, page);
    if (typeof got === "string") {
      return got;
    }
    all.push(...got.runs);
    if (
      got.runs.length < RUN_PAGE ||
      (got.total !== undefined && all.length >= got.total)
    ) {
      return got.total !== undefined && all.length < got.total
        ? `The ${workflow.file} run listing reports ${got.total} runs in this window but its pages hold ${all.length}, so some may be missing. Pass --since with a later time to narrow the window.`
        : all;
    }
  }
  return `The ${workflow.file} run listing has more than ${MAX_RUN_PAGES * RUN_PAGE} runs in this window, the most one poll reads (MAX_RUN_PAGES in github-runs.ts). GitHub lists no more than ${LISTING_CAP} runs of a filtered listing; pass --since with a later time to narrow the window.`;
}

async function fromRuns(
  runner: Runner,
  repo: string,
  known: Stretch,
): Promise<EventInput[] | string> {
  const out: EventInput[] = [];
  for (const workflow of WORKFLOWS) {
    const { kind } = workflow;
    const runs = await workflowRuns(runner, repo, workflow, known);
    if (typeof runs === "string") {
      return runs;
    }
    for (const raw of runs) {
      const id = count(raw["id"]);
      if (id === undefined || known.have.has(`github:${kind}:${id}`)) {
        continue;
      }
      let conclusion = raw["conclusion"];
      let at = raw["updated_at"];
      if ((count(raw["run_attempt"]) ?? 1) > 1) {
        const first = await firstAttempt(runner, repo, id);
        if (typeof first === "string") {
          return first;
        }
        ({ conclusion, at } = first);
      }
      const outcome = outcomeOf(conclusion);
      const time = when(at);
      if (outcome !== undefined && time !== undefined) {
        out.push({
          id: `github:${kind}:${id}`,
          source: "github",
          kind,
          occurredAt: time,
          outcome,
        });
      }
    }
  }
  return out;
}

const REVERT_SUBJECT = /^Revert "/;
const REVERT_BODY = /\bThis reverts commit\b/;

async function fromReverts(
  runner: Runner,
  repo: string,
  since?: string,
  until?: string,
): Promise<EventInput[] | string> {
  const commits = await pages(
    runner,
    "api commits",
    `repos/${repo}/commits?sha=main${since === undefined ? "" : `&since=${since}`}${until === undefined ? "" : `&until=${until}`}`,
    since,
  );
  if (typeof commits === "string") {
    return commits;
  }
  const out: EventInput[] = [];
  for (const raw of commits) {
    const commit = asRecord(raw["commit"]);
    const message =
      typeof commit["message"] === "string" ? commit["message"] : "";
    const sha = raw["sha"];
    const at = when(asRecord(commit["committer"])["date"]);
    if (
      typeof sha === "string" &&
      /^[0-9a-f]{7,64}$/.test(sha) &&
      at !== undefined &&
      (REVERT_SUBJECT.test(message) || REVERT_BODY.test(message))
    ) {
      out.push({
        id: `github:main.revert:${sha}`,
        source: "github",
        kind: "main.revert",
        occurredAt: at,
      });
    }
  }
  return out;
}

/**
 * The run and revert events of one stretch of a signals poll's window, from `since`, up to `until`
 * when it is a closed day of a catch-up, else to now. A run's result is its first attempt, so a
 * failure re-run to success is still seen; a run the ledger holds is skipped. A run or commit
 * listing that cannot reach back to `since` fails the stretch instead of returning part of it.
 */
export async function fromStretch(
  runner: Runner,
  repo: string,
  known: Stretch,
): Promise<EventInput[] | string> {
  const runs = await fromRuns(runner, repo, known);
  if (typeof runs === "string") {
    return runs;
  }
  const reverts = await fromReverts(runner, repo, known.since, known.until);
  return typeof reverts === "string" ? reverts : [...runs, ...reverts];
}
