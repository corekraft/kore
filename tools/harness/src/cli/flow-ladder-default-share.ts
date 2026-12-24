import { decisionSupersedesOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import {
  defaultShare,
  type ClosedDecision,
  type DefaultEvent,
  type DefaultShare,
  type DefaultWeek,
} from "../flow/index.js";
import {
  DEFAULT_DECISION,
  ghList,
  ghPages,
  overturnEvents,
  type LedgerEvent,
} from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./decision-default-reads.js";
import { openLedger } from "./ledger-commands.js";
import { markerCommentFilter, ownerLogin } from "./poll-helpers.js";

const CLOSED_LIMIT = 5000;

const HEADING =
  "Default share, from decision.defaulted by week of the default (an audit would-default counts apart); reverts are the owner's first reply after a default comment or a decision.overturned, by week of the default:";

const HEADING_SUPERSEDES =
  "Default share, from decision.defaulted by week of the default (an audit would-default counts apart); reverts are the owner's first reply after a default comment, a decision.overturned, or a decision.superseded that names the default's decision, by week of the default:";

const NONE_YET = "  no default is recorded yet";

const numbered = (events: readonly LedgerEvent[]): DefaultEvent[] =>
  events.flatMap((event) =>
    event.number === undefined
      ? []
      : [{ number: event.number, at: new Date(event.occurredAt) }],
  );

const replaced = (events: readonly LedgerEvent[]): DefaultEvent[] =>
  events.flatMap((event) =>
    event.supersedes === undefined
      ? []
      : [{ number: event.supersedes, at: new Date(event.occurredAt) }],
  );

async function closedDecisions(
  context: CommandContext,
  repo: string,
): Promise<ClosedDecision[] | string> {
  const listed = await ghList(context.deps.runner, "issue list", [
    "issue",
    "list",
    "--repo",
    repo,
    "--label",
    "shape:decision",
    "--state",
    "closed",
    "--limit",
    String(CLOSED_LIMIT),
    "--json",
    "number,closedAt",
  ]);
  if (typeof listed === "string") {
    return listed;
  }
  if (listed.length >= CLOSED_LIMIT) {
    return `gh issue list printed ${CLOSED_LIMIT} closed decisions, the most one flow ladder read holds, so the default share would miss some. Raise CLOSED_LIMIT in tools/harness/src/cli/flow-ladder-default-share.ts.`;
  }
  return listed.map((raw) => ({
    number: Number(raw["number"]),
    closedAt: new Date(String(raw["closedAt"])),
  }));
}

async function repliesAfterDefaults(
  context: CommandContext,
  repo: string,
  owner: string,
  defaulted: readonly DefaultEvent[],
): Promise<DefaultEvent[] | string> {
  const keep = await markerCommentFilter(context);
  if (typeof keep === "string") {
    return keep;
  }
  const out: DefaultEvent[] = [];
  for (const issue of new Set(defaulted.map((event) => event.number))) {
    const comments = await ghPages(
      context.deps.runner,
      `api issues/${issue}/comments`,
      `repos/${repo}/issues/${issue}/comments`,
    );
    if (typeof comments === "string") {
      return comments;
    }
    const kept = keep(comments, `the comments on issue #${issue}`);
    if (typeof kept === "string") {
      return kept;
    }
    for (const event of overturnEvents(issue, kept, owner, DEFAULT_DECISION)) {
      out.push({ number: issue, at: new Date(event.occurredAt) });
    }
  }
  return out;
}

async function supersedesOn(
  context: CommandContext,
): Promise<boolean | string> {
  try {
    return await decisionSupersedesOn(
      context.deps.fs,
      await context.deps.root(),
    );
  } catch (error) {
    if (error instanceof FlagError) {
      return error.message;
    }
    throw error;
  }
}

export async function readDefaultShare(
  context: CommandContext,
): Promise<{ share: DefaultShare; supersedes: boolean } | { error: string }> {
  const supersedes = await supersedesOn(context);
  if (typeof supersedes === "string") {
    return { error: supersedes };
  }
  const opened = await openLedger(context);
  if ("error" in opened) {
    return { error: opened.error };
  }
  const repo = await repoOf(context);
  if ("error" in repo) {
    return { error: repo.error };
  }
  const owner = await ownerLogin(context, repo.value);
  if (typeof owner !== "string") {
    return { error: owner.error };
  }
  const defaults = (await opened.ledger.list({ kind: "decision.defaulted" }))
    .events;
  const overturned = (await opened.ledger.list({ kind: "decision.overturned" }))
    .events;
  const superseded = supersedes
    ? (await opened.ledger.list({ kind: "decision.superseded" })).events
    : [];
  const closed = await closedDecisions(context, repo.value);
  if (typeof closed === "string") {
    return { error: closed };
  }
  const defaulted = numbered(defaults.filter((e) => e.wouldDefault !== true));
  const replies = await repliesAfterDefaults(
    context,
    repo.value,
    owner,
    defaulted,
  );
  if (typeof replies === "string") {
    return { error: replies };
  }
  return {
    share: defaultShare({
      defaulted,
      wouldDefault: numbered(defaults.filter((e) => e.wouldDefault === true)),
      closed,
      overturns: [...numbered(overturned), ...replies],
      superseded: replaced(superseded),
    }),
    supersedes,
  };
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

const tail = (counts: { reverted: number; wouldDefault: number }) =>
  `reverted ${counts.reverted}; audit would-defaults ${counts.wouldDefault}`;

function overallLine(share: DefaultShare): string {
  return share.defaultShare === null
    ? `  no decision closed since the first recorded default; ${tail(share)}`
    : `  ${share.defaulted} of ${share.defaulted + share.answered} closed decisions closed by default (${percent(share.defaultShare)}); ${tail(share)}`;
}

function weekLine(week: DefaultWeek): string {
  return week.defaultShare === null
    ? `  ${week.week}: no decision closed; ${tail(week)}`
    : `  ${week.week}: ${week.defaulted} of ${week.defaulted + week.answered} closed by default (${percent(week.defaultShare)}); ${tail(week)}`;
}

export function defaultShareLines(
  share: DefaultShare,
  supersedes: boolean,
): string[] {
  return [
    supersedes ? HEADING_SUPERSEDES : HEADING,
    ...(share.weeks.length === 0
      ? [NONE_YET]
      : [overallLine(share), ...share.weeks.map(weekLine)]),
  ];
}
