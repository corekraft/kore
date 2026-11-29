// The windowed share of a signals poll (#2517): the runs and commits of the window, read a day at
// a time while a catch-up lasts, then the owner's actions. They start a day before the latest
// recorded signal and spend the windowed share of the poll's request budget. Each keeps its own
// resume point, since the runs a poll records move that start on past owner actions not yet read.
import type { Clock, Runner } from "../runtime/index.js";
import { DAY_MS } from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { fromStretch } from "./github-runs.js";
import type { PollCursor } from "./poll-cursor.js";
import type { EventInput } from "./schema.js";

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/** The runs and reverts of a window, as far as the windowed share reached, and where the next poll resumes. */
interface Stepped {
  events: EventInput[];
  /** The start of the first day not read, when the share ran out; unset once the window reached now. */
  through?: string;
  warning?: string;
}

/**
 * The run and revert events from `start` to now, read a closed day at a time, oldest first, while
 * more than two days remain, then the rest with no upper bound, as one poll read the whole window
 * before (#2517). When the windowed share runs out, the days already read are kept and the first
 * day not read is where the next poll resumes, so a long catch-up advances poll by poll.
 */
async function fromWindow(
  runner: Runner,
  repo: string,
  have: Set<string>,
  start: string,
  now: number,
): Promise<Stepped | string> {
  const out: EventInput[] = [];
  let from = start;
  for (;;) {
    const until =
      now - Date.parse(from) > 2 * DAY_MS
        ? iso(Date.parse(from) + DAY_MS)
        : undefined;
    let stretch: EventInput[] | string;
    try {
      stretch = await fromStretch(runner, repo, {
        have,
        since: from,
        ...(until === undefined ? {} : { until }),
      });
    } catch (error) {
      if (!(error instanceof BudgetSpent)) {
        throw error;
      }
      return {
        events: out,
        through: from,
        warning: `The windowed share of the poll's gh request budget (${error.limit} calls) ran out while reading the check.yml and nightly.yml runs and the main commits from ${from}. What came before is recorded; the next poll resumes there, a day at a time.`,
      };
    }
    if (typeof stretch === "string") {
      return stretch;
    }
    out.push(...stretch);
    if (until === undefined) {
      return { events: out };
    }
    from = until;
  }
}

/** The owner's actions, or, when the windowed share ran out before their listings finished, where the next poll reads them from. */
async function ownerActions(
  runner: Runner,
  repo: string,
  owner: string,
  since: string | undefined,
): Promise<
  { events: EventInput[]; warnings: string[]; from?: string } | string
> {
  try {
    return await fromActions(runner, repo, owner, since);
  } catch (error) {
    if (!(error instanceof BudgetSpent)) {
      throw error;
    }
    return {
      events: [],
      ...(since === undefined ? {} : { from: since }),
      warnings: [
        `The windowed share of the poll's gh request budget (${error.limit} calls) ran out before the owner-action listings finished, so none of them is recorded. The next poll reads them again from ${since ?? "a day before now"}.`,
      ],
    };
  }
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

/** What the windowed listings need: the runner of the windowed share, the clock, and whose actions count. */
export interface WindowedDeps {
  runner: Runner;
  clock: Clock;
  repo: string;
  owner: string;
  since?: string;
}

/** What the windowed listings read, where an unfinished catch-up resumes, and their warnings. */
export interface Windowed {
  events: EventInput[];
  /** The start of the first day of runs and commits not read; unset once they reached now. */
  through?: string;
  /** Where the owner's actions start when the share ran out before they were read; unset once read. */
  actionsFrom?: string;
  warnings: string[];
}

/** The earliest of the times given. */
const earliest = (...times: (string | undefined)[]): string | undefined =>
  times.filter((t) => t !== undefined).sort()[0];

/**
 * The runs, reverts and owner actions of the window, or the message of the first listing that
 * failed. The runs and commits resume at the cursor's `signals` point while a catch-up lasts; a
 * --since can still reach back further. The owner's actions read from the window start, or from
 * the cursor's earlier `actions` point that a spent share left, so the runs recorded in between
 * never move their start past an action not yet read.
 */
export async function readWindowed(
  deps: WindowedDeps,
  known: { kind: string; occurredAt: string }[],
  have: Set<string>,
  resume: Pick<PollCursor, "signals" | "actions">,
): Promise<Windowed | string> {
  const since = windowStart(known, deps.clock, deps.since);
  const from =
    resume.signals === undefined ? since : earliest(deps.since, resume.signals);
  const now = deps.clock.now().getTime();
  const window = await fromWindow(
    deps.runner,
    deps.repo,
    have,
    from ?? iso(now - DAY_MS),
    now,
  );
  const actions = await ownerActions(
    deps.runner,
    deps.repo,
    deps.owner,
    earliest(since, resume.actions),
  );
  if (typeof window === "string") {
    return window;
  }
  if (typeof actions === "string") {
    return actions;
  }
  return {
    events: [...window.events, ...actions.events],
    ...(window.through === undefined ? {} : { through: window.through }),
    ...(actions.from === undefined ? {} : { actionsFrom: actions.from }),
    warnings: [
      ...(window.warning === undefined ? [] : [window.warning]),
      ...actions.warnings,
    ],
  };
}
