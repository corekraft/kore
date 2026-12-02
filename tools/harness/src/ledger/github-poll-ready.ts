import type { Runner } from "../runtime/index.js";
import { asRecord, count, json, list, when, type Raw } from "./github-gh.js";
import { BudgetSpent } from "./github-rate.js";
import type { EventInput } from "./schema.js";

const READY_LABEL = "ready-for-agent";
const READY_PAGE = 100;
const SEARCH_CAP = 1000;
const MAX_READY_PAGES = SEARCH_CAP / READY_PAGE;
const TIMELINE_PAGE = 100;
const BLOCKERS_PAGE = 100;
const MAX_TIMELINE_PAGES = 10;
const BLOCKER_EVENTS: readonly unknown[] = [
  "blocked_by_added",
  "blocked_by_removed",
];

interface Unblocked {
  number: number;
  createdAt: string | undefined;
}

const readyQuery = (repo: string) =>
  `query($after: String) { search(query: "repo:${repo} is:issue is:open label:${READY_LABEL}", type: ISSUE, first: ${READY_PAGE}, after: $after) { issueCount pageInfo { hasNextPage endCursor } nodes { ... on Issue { number createdAt issueDependenciesSummary { blockedBy } } } } }`;

const UNREADABLE =
  "gh ready-for-agent search did not print the issue search the poll reads; the gh version may have changed its output.";

interface ReadyPage {
  nodes: unknown[];
  issueCount: number;
  next: string | undefined;
}

async function readyPage(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  after: string | undefined,
): Promise<ReadyPage | string> {
  const answer = await json(runner, "ready-for-agent search", [
    "api",
    "graphql",
    "-f",
    `query=${readyQuery(repo)}`,
    ...(after === undefined ? [] : ["-f", `after=${after}`]),
  ]);
  await refresh();
  if (typeof answer === "string") {
    return answer;
  }
  const search = asRecord(asRecord(asRecord(answer)["data"])["search"]);
  const nodes = search["nodes"];
  if (!Array.isArray(nodes)) {
    return UNREADABLE;
  }
  const issueCount = search["issueCount"];
  if (
    typeof issueCount !== "number" ||
    !Number.isSafeInteger(issueCount) ||
    issueCount < 0
  ) {
    return UNREADABLE;
  }
  const pageInfo = asRecord(search["pageInfo"]);
  if (pageInfo["hasNextPage"] !== true) {
    return { nodes, issueCount, next: undefined };
  }
  const next = pageInfo["endCursor"];
  return typeof next === "string" && next !== ""
    ? { nodes, issueCount, next }
    : UNREADABLE;
}

async function readyNodes(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
): Promise<unknown[] | string> {
  const nodes: unknown[] = [];
  let after: string | undefined;
  for (let page = 1; page <= MAX_READY_PAGES; page++) {
    const got = await readyPage(runner, refresh, repo, after);
    if (typeof got === "string") {
      return got;
    }
    nodes.push(...got.nodes);
    if (got.next === undefined) {
      if (got.issueCount > nodes.length) {
        return `The ready-for-agent search reports ${got.issueCount} open issues but its pages read ${nodes.length}, so some may be missing. GitHub search returns at most ${SEARCH_CAP} results; split the search in github-poll-ready.ts to read the rest.`;
      }
      return nodes;
    }
    after = got.next;
  }
  return `The ready-for-agent search lists a page past ${MAX_READY_PAGES * READY_PAGE} open issues, so some may be missing. GitHub search returns at most ${SEARCH_CAP} results; split the search in github-poll-ready.ts to read the rest.`;
}

async function unblockedIssues(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
): Promise<Unblocked[] | string> {
  const nodes = await readyNodes(runner, refresh, repo);
  if (typeof nodes === "string") {
    return nodes;
  }
  const out: Unblocked[] = [];
  for (const node of nodes) {
    const raw = asRecord(node);
    const number = count(raw["number"]);
    const blocked = asRecord(raw["issueDependenciesSummary"])["blockedBy"];
    if (typeof blocked !== "number") {
      return UNREADABLE;
    }
    if (number !== undefined && blocked === 0) {
      out.push({ number, createdAt: when(raw["createdAt"]) });
    }
  }
  return out;
}

async function timelineOf(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  number: number,
): Promise<Raw[] | string> {
  const events: Raw[] = [];
  for (let page = 1; page <= MAX_TIMELINE_PAGES; page++) {
    const got = await list(runner, `issue ${number} timeline`, [
      "api",
      `repos/${repo}/issues/${number}/timeline?per_page=${TIMELINE_PAGE}&page=${page}`,
    ]);
    await refresh();
    if (typeof got === "string") {
      return got;
    }
    events.push(...got);
    if (got.length < TIMELINE_PAGE) {
      return events;
    }
  }
  return `gh issue ${number} timeline has more than ${MAX_TIMELINE_PAGES * TIMELINE_PAGE} events, so its readiness may be missing; raise MAX_TIMELINE_PAGES in github-poll-ready.ts.`;
}

async function blockersOf(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  number: number,
): Promise<Raw[] | string> {
  const got = await list(runner, `issue ${number} blockers`, [
    "api",
    `repos/${repo}/issues/${number}/dependencies/blocked_by?per_page=${BLOCKERS_PAGE}`,
  ]);
  await refresh();
  if (typeof got === "string") {
    return got;
  }
  if (got.length >= BLOCKERS_PAGE) {
    return `gh issue ${number} blockers has ${BLOCKERS_PAGE} or more entries, so the latest close may be missing; raise BLOCKERS_PAGE in github-poll-ready.ts.`;
  }
  return got;
}

const isReadinessEvent = (raw: Raw): boolean =>
  raw["event"] === "labeled"
    ? asRecord(raw["label"])["name"] === READY_LABEL
    : BLOCKER_EVENTS.includes(raw["event"]);

const momentsOf = (timeline: Raw[], blockers: Raw[]): string[] =>
  [
    ...timeline.filter(isReadinessEvent).map((raw) => when(raw["created_at"])),
    ...blockers.map((raw) =>
      raw["state"] === "closed" ? when(raw["closed_at"]) : undefined,
    ),
  ].filter((moment): moment is string => moment !== undefined);

const latest = (moments: string[]): string | undefined =>
  moments.reduce<string | undefined>(
    (best, moment) =>
      best === undefined || Date.parse(moment) > Date.parse(best)
        ? moment
        : best,
    undefined,
  );

function readyEvent(
  number: number,
  createdAt: string | undefined,
  timeline: Raw[],
  blockers: Raw[],
): EventInput | undefined {
  const start = timeline.filter(isReadinessEvent).at(-1);
  const tag = start === undefined ? "created" : count(start["id"]);
  const occurredAt = latest(momentsOf(timeline, blockers)) ?? createdAt;
  if (tag === undefined || occurredAt === undefined) {
    return undefined;
  }
  return {
    id: `github:issue.ready:${number}:${tag}`,
    source: "github",
    kind: "issue.ready",
    occurredAt,
    number,
  };
}

export interface ReadyLap {
  events: EventInput[];
  resume?: number;
  warning?: string;
}

function lapOf(issues: Unblocked[], after: number | undefined): Unblocked[] {
  const ordered = [...issues].sort((a, b) => a.number - b.number);
  if (after === undefined) {
    return ordered;
  }
  return [
    ...ordered.filter((issue) => issue.number > after),
    ...ordered.filter((issue) => issue.number <= after),
  ];
}

function stopped(
  spent: BudgetSpent,
  where: string,
  events: EventInput[],
  resume: number | undefined,
): ReadyLap {
  const next =
    resume === undefined
      ? "The next poll starts the lap again"
      : `The next poll resumes after #${resume}`;
  return {
    events,
    ...(resume === undefined ? {} : { resume }),
    warning: `The ready pass spent its share of the poll's gh request budget (${spent.limit} calls) ${where}. ${next}, so each issue's readiness is read once a lap of a few polls.`,
  };
}

async function readinessOf(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  issue: Unblocked,
): Promise<EventInput | undefined | string> {
  const timeline = await timelineOf(runner, refresh, repo, issue.number);
  if (typeof timeline === "string") {
    return timeline;
  }
  const blockers = await blockersOf(runner, refresh, repo, issue.number);
  if (typeof blockers === "string") {
    return blockers;
  }
  return readyEvent(issue.number, issue.createdAt, timeline, blockers);
}

export async function readyEvents(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  after?: number,
): Promise<ReadyLap | string> {
  let issues: Unblocked[] | string;
  try {
    issues = await unblockedIssues(runner, refresh, repo);
  } catch (error) {
    if (!(error instanceof BudgetSpent)) {
      throw error;
    }
    const where = "before its search of the ready-for-agent issues finished";
    return stopped(error, where, [], after);
  }
  if (typeof issues === "string") {
    return issues;
  }
  return readLap(runner, refresh, repo, lapOf(issues, after), after);
}

async function readLap(
  runner: Runner,
  refresh: () => Promise<void>,
  repo: string,
  lap: Unblocked[],
  after: number | undefined,
): Promise<ReadyLap | string> {
  const out: EventInput[] = [];
  let resume = after;
  for (const [done, issue] of lap.entries()) {
    let event: EventInput | undefined | string;
    try {
      event = await readinessOf(runner, refresh, repo, issue);
    } catch (error) {
      if (!(error instanceof BudgetSpent)) {
        throw error;
      }
      const where = `after ${done} of ${lap.length} unblocked ready-for-agent issues`;
      return stopped(error, where, out, resume);
    }
    if (typeof event === "string") {
      return event;
    }
    if (event !== undefined) {
      out.push(event);
    }
    resume = issue.number;
  }
  return { events: out };
}
