import type { Clock, Runner } from "../runtime/index.js";
import { DAY_MS } from "./github-gh.js";
import { fromActions, type CommentFilter } from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { fromStretch } from "./github-runs.js";
import type { PollCursor } from "./poll-cursor.js";
import type { EventInput } from "./schema.js";

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

interface Stepped {
  events: EventInput[];
  through?: string;
  warning?: string;
}

async function fromWindow(
  runner: Runner,
  repo: string,
  have: ReadonlySet<string>,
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

async function ownerActions(
  runner: Runner,
  repo: string,
  owner: string,
  keep: CommentFilter,
  since: string | undefined,
): Promise<
  { events: EventInput[]; warnings: string[]; from?: string } | string
> {
  try {
    return await fromActions(runner, repo, owner, keep, since);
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

function windowStart(
  known: { kind: string; occurredAt: string }[],
  clock: Clock,
  since: string | undefined,
): string | undefined {
  const latest = known
    .filter((e) => SIGNAL_KINDS.includes(e.kind))
    .map((e) => Date.parse(e.occurredAt))
    .reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
  const from = Number.isFinite(latest) ? latest : clock.now().getTime();
  const recent = new Date(from - DAY_MS).toISOString().replace(/\.\d+Z$/, "Z");
  return Number.isFinite(latest)
    ? [since, recent].filter((t) => t !== undefined).sort()[0]
    : (since ?? recent);
}

export interface WindowedDeps {
  runner: Runner;
  clock: Clock;
  repo: string;
  owner: string;
  keep: CommentFilter;
  since?: string;
}

export interface Windowed {
  events: EventInput[];
  through?: string;
  actionsFrom?: string;
  warnings: string[];
}

const earliest = (...times: (string | undefined)[]): string | undefined =>
  times.filter((t) => t !== undefined).sort()[0];

export async function readWindowed(
  deps: WindowedDeps,
  known: { kind: string; occurredAt: string }[],
  have: ReadonlySet<string>,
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
    deps.keep,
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
