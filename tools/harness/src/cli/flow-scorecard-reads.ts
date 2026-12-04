import type { ScorecardSource } from "../goal/index.js";
import { IdeaRepository } from "../idea/index.js";
import { ghJson, type LedgerEvent } from "../ledger/index.js";
import { linkedIssuesOf } from "../products/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";

const LIMIT = 1000;
const DAY_MS = 86_400_000;
const CLOSED_WEEKS = 2;
const MERGED_WEEKS = 4;
const DECISION_LABEL = "shape:decision";

interface Listed {
  readonly number: number;
  readonly title?: string;
  readonly body?: string;
  readonly labels?: readonly { readonly name: string }[];
  readonly closedAt?: string;
  readonly createdAt?: string;
  readonly stateReason?: string;
}

class ReadFailed extends Error {}

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

function weeks(now: Date, count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const to = now.getTime() - (count - 1 - index) * 7 * DAY_MS;
    return `${day(to - 7 * DAY_MS)}..${day(to)}`;
  });
}

const labelsOf = (issue: Listed) =>
  (issue.labels ?? []).map(({ name }) => name);

type List = (what: string, args: readonly string[]) => Promise<Listed[]>;

function lister({ deps }: CommandContext, repo: string): List {
  return async (what, args) => {
    const answer = await ghJson(deps.runner, what, [
      ...args,
      "--repo",
      repo,
      "--limit",
      String(LIMIT),
    ]);
    if (typeof answer === "string") {
      throw new ReadFailed(answer);
    }
    const items = answer as Listed[];
    if (items.length >= LIMIT) {
      throw new ReadFailed(
        `gh listed ${LIMIT} ${what}, the most one read takes, so the figures could be short and nothing was written. GitHub's search returns no more than that, so split the ${what} read into shorter date ranges, or page it, in tools/harness/src/cli/flow-scorecard-reads.ts, then rerun.`,
      );
    }
    return items;
  };
}

async function weekly(
  list: List,
  what: string,
  now: Date,
  count: number,
  query: {
    kind: string;
    state: string;
    search: string;
    field: string;
    label?: string;
  },
): Promise<Listed[]> {
  const found: Listed[] = [];
  for (const range of weeks(now, count)) {
    found.push(
      ...(await list(what, [
        query.kind,
        "list",
        "--state",
        query.state,
        "--search",
        `${query.search}:${range}`,
        ...(query.label === undefined ? [] : ["--label", query.label]),
        "--json",
        query.field,
      ])),
    );
  }
  return [...new Map(found.map((item) => [item.number, item])).values()];
}

async function readGithub(list: List, now: Date) {
  const closed = await weekly(list, "closed issues", now, CLOSED_WEEKS, {
    kind: "issue",
    state: "closed",
    search: "closed",
    field: "number,labels,closedAt,stateReason",
  });
  const merged = await weekly(list, "merged pull requests", now, MERGED_WEEKS, {
    kind: "pr",
    state: "merged",
    search: "merged",
    field: "number,body",
  });
  const pulls = await list("open pull requests", [
    "pr",
    "list",
    "--state",
    "open",
    "--json",
    "number,body",
  ]);
  const issues = await list("open issues", [
    "issue",
    "list",
    "--state",
    "open",
    "--json",
    "number,title,body,labels",
  ]);
  const decisions = await weekly(list, "decision issues", now, CLOSED_WEEKS, {
    kind: "issue",
    state: "all",
    search: "created",
    field: "number,createdAt",
    label: DECISION_LABEL,
  });
  return { closed, merged, pulls, issues, decisions };
}

const linked = (listed: readonly Listed[]) =>
  new Set(listed.flatMap((pull) => linkedIssuesOf(pull.body ?? "")));

function sourceOf(
  github: Awaited<ReturnType<typeof readGithub>>,
  events: LedgerEvent[],
  harnessIdeas: ReadonlySet<string>,
  skippedLines: number,
): ScorecardSource {
  const { closed, merged, pulls, issues, decisions } = github;
  const inFlight = linked(pulls);
  return {
    facts: {
      closed: closed.map((issue) => ({
        number: issue.number,
        labels: labelsOf(issue),
        closedAt: issue.closedAt ?? "",
        stateReason: issue.stateReason ?? "",
      })),
      mergedLinks: linked(merged),
      events,
      decisions: decisions.map((issue) => ({
        number: issue.number,
        createdAt: issue.createdAt ?? "",
      })),
      inFlight: issues
        .filter((issue) => inFlight.has(issue.number))
        .map((issue) => ({ number: issue.number, labels: labelsOf(issue) })),
    },
    open: issues
      .filter((issue) => labelsOf(issue).includes(DECISION_LABEL))
      .map((issue) => ({
        issue: issue.number,
        title: issue.title ?? "",
        body: issue.body ?? "",
      })),
    harnessIdeas,
    skippedLines,
  };
}

export async function readScorecardSource(
  context: CommandContext,
  repo: string,
  now: Date,
): Promise<ScorecardSource | { readonly error: string }> {
  const { deps } = context;
  const opened = await openLedger(context);
  if ("error" in opened) {
    return { error: opened.error };
  }
  try {
    const github = await readGithub(lister(context, repo), now);
    const ideas = new IdeaRepository(deps.fs, deps.clock, await deps.root());
    const { events, skipped } = await opened.ledger.list({});
    const harness = (await ideas.list())
      .filter((idea) => idea.harness !== undefined)
      .map((idea) => idea.number);
    return sourceOf(github, events, new Set(harness), skipped);
  } catch (error) {
    if (error instanceof ReadFailed) {
      return { error: error.message };
    }
    throw error;
  }
}
