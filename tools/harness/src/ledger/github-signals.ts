import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { GithubPollResult } from "./github-poll.js";
import type { Ledger } from "./ledger.js";
import { acquire } from "./poll-lock.js";
import type { EventInput } from "./schema.js";

/**
 * The outcome signals agents do not write: how GitHub's own workflow runs
 * concluded (first attempts of runs GitHub started), which commits landed on
 * main as reverts, and when the owner login acted. Only numbers, conclusions
 * and times are kept: never a title, body, message or login. `owner.action`
 * trusts the login, which agents share until #336.
 */

import {
  DAY_MS,
  asRecord,
  count,
  json,
  pages,
  when,
  type Raw,
} from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import { decisionIssues, fromOverturns } from "./github-overturns.js";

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

interface Known {
  have: Set<string>;
  /** Where to start: --since, else a day before the latest recorded signal. */
  since?: string;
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
  since: string | undefined,
  page: number,
): Promise<{ runs: Raw[]; total: number | undefined } | string> {
  const query = new URLSearchParams({
    per_page: String(RUN_PAGE),
    page: String(page),
    status: "completed",
    event: workflow.event,
    ...("branch" in workflow ? { branch: workflow.branch } : {}),
    ...(since === undefined ? {} : { created: `>=${since}` }),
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
  since: string | undefined,
): Promise<Raw[] | string> {
  const all: Raw[] = [];
  for (let page = 1; page <= MAX_RUN_PAGES; page++) {
    const got = await runsPage(runner, repo, workflow, since, page);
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
  return `The ${workflow.file} run listing has more than ${MAX_RUN_PAGES * RUN_PAGE} runs in this window, the most one poll reads (MAX_RUN_PAGES in github-signals.ts). GitHub lists no more than ${LISTING_CAP} runs of a filtered listing; pass --since with a later time to narrow the window.`;
}

async function fromRuns(
  runner: Runner,
  repo: string,
  known: Known,
): Promise<EventInput[] | string> {
  const out: EventInput[] = [];
  for (const workflow of WORKFLOWS) {
    const { kind } = workflow;
    const runs = await workflowRuns(runner, repo, workflow, known.since);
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
): Promise<EventInput[] | string> {
  const commits = await pages(
    runner,
    "api commits",
    `repos/${repo}/commits?sha=main${since === undefined ? "" : `&since=${since}`}`,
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

const SIGNAL_KINDS = [
  "ci.main",
  "ci.nightly",
  "main.revert",
  "owner.action",
  "advisor.overturned",
];

/** Where a poll starts: a day before the latest recorded signal, or before now when none is. */
function windowStart(
  known: { kind: string; occurredAt: string }[],
  clock: Clock,
  since: string | undefined,
): string | undefined {
  const latest = known
    .filter((e) => SIGNAL_KINDS.includes(e.kind))
    .map((e) => Date.parse(e.occurredAt))
    .reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
  // The earlier of --since and the default: a --since can reach back further,
  // never step over a run recorded after the latest signal.
  // With nothing recorded it is a day before now: an unbounded first poll lists
  // every run and fails on the cap, so no signal was ever recorded.
  const from = Number.isFinite(latest) ? latest : clock.now().getTime();
  const recent = new Date(from - DAY_MS).toISOString().replace(/\.\d+Z$/, "Z");
  return Number.isFinite(latest)
    ? [since, recent].filter((t) => t !== undefined).sort()[0]
    : (since ?? recent);
}

/**
 * Appends ci.main, ci.nightly, main.revert and owner.action events that the
 * ledger does not hold. Ids come from GitHub's own run, commit, comment, event
 * and review ids, so re-polling appends nothing, and a run's result is its
 * first attempt, so a failure re-run to success is still seen. `since` bounds what is
 * fetched, but never later than a day before the latest recorded signal. A run or
 * commit listing that cannot reach back that far fails the poll instead of recording
 * part of it; an owner-action listing records what it read and its warning is
 * returned with the result. `owner` is the one login whose actions are kept.
 */
export async function pollSignals(deps: {
  ledger: Ledger;
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  owner: string;
  since?: string;
}): Promise<GithubPollResult> {
  const held = await acquire(
    deps.fs,
    deps.clock,
    `${deps.ledger.path}.signals.lock`,
  );
  if (!held.ok) {
    return { ok: false, message: held.message };
  }
  try {
    const { events: known } = await deps.ledger.list({ source: "github" });
    // The decisions name the issues to read: a decision may be older than the window below.
    const decided = await deps.ledger.list({ kind: "decision.made" });
    const since = windowStart(known, deps.clock, deps.since);
    const have = new Set(known.map((e) => e.id));
    const warnings: string[] = [];
    const parts = [
      await fromRuns(deps.runner, deps.repo, {
        have,
        ...(since === undefined ? {} : { since }),
      }),
      await fromReverts(deps.runner, deps.repo, since),
      await fromActions(deps.runner, deps.repo, deps.owner, since).then(
        (actions) => {
          if (typeof actions === "string") {
            return actions;
          }
          warnings.push(...actions.warnings);
          return actions.events;
        },
      ),
      await fromOverturns(
        deps.runner,
        deps.repo,
        deps.owner,
        decisionIssues(decided.events),
      ),
    ];
    const failed = parts.find((p) => typeof p === "string");
    if (typeof failed === "string") {
      return { ok: false, message: failed };
    }
    const planned = (parts as EventInput[][])
      .flat()
      .filter((e) => !have.has(e.id ?? ""))
      .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
    for (const input of planned) {
      const result = await deps.ledger.record(input);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
    }
    return {
      ok: true,
      recorded: planned.length,
      events: planned,
      ...(warnings.length === 0 ? {} : { warnings }),
    };
  } finally {
    await held.release();
  }
}
