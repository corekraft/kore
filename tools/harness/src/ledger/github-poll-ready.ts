import type { Runner } from "../runtime/index.js";
import { asRecord, count, json, list, when, type Raw } from "./github-gh.js";
import { BudgetSpent } from "./github-rate.js";
import type { EventInput } from "./schema.js";

const READY_LABEL = "ready-for-agent";
/** The open issues the search reads in one page. */
const READY_PAGE = 100;
/** The most results GitHub search returns: it lists no page past this many, so a longer search reads short. */
const SEARCH_CAP = 1000;
/** The search is read this many pages deep, which reaches the whole of SEARCH_CAP; more than that refuses the poll. */
const MAX_READY_PAGES = SEARCH_CAP / READY_PAGE;
const TIMELINE_PAGE = 100;
/** The blockers an issue is read with in one page; a full page is refused, since a later one may hold the latest close. */
const BLOCKERS_PAGE = 100;
/** A timeline is read this many pages deep, oldest first; a longer one is refused. */
const MAX_TIMELINE_PAGES = 10;
/** GitHub's timeline events for a blocker link. The removal is not yet seen on a live timeline. */
const BLOCKER_EVENTS: readonly unknown[] = [
  "blocked_by_added",
  "blocked_by_removed",
];

/** An open issue labelled ready-for-agent with no open blocker, and when it was opened. */
interface Unblocked {
  number: number;
  createdAt: string | undefined;
}

/** The search for one page; `$after` is the cursor of the page before it, unset for the first. */
const readyQuery = (repo: string) =>
  `query($after: String) { search(query: "repo:${repo} is:issue is:open label:${READY_LABEL}", type: ISSUE, first: ${READY_PAGE}, after: $after) { issueCount pageInfo { hasNextPage endCursor } nodes { ... on Issue { number createdAt issueDependenciesSummary { blockedBy } } } } }`;

const UNREADABLE =
  "gh ready-for-agent search did not print the issue search the poll reads; the gh version may have changed its output.";

/** One search page: its issues, the open issues the search reports, and the cursor of the page after it, if any. */
interface ReadyPage {
  nodes: unknown[];
  issueCount: number;
  next: string | undefined;
}

/** One page of the ready-for-agent search, after the given cursor, or the message of what failed. */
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

/**
 * Every open ready-for-agent issue the search lists, page after page, or the
 * message of what failed. A search that reports more open issues than its
 * pages hold is refused, since GitHub lists no page past SEARCH_CAP.
 */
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

/** The open ready-for-agent issues with no open blocker, or the message of what failed. */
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

/** Every page of an issue's timeline, oldest first, or the message of what failed. */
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

/** The closed blockers of an issue, as the blocked_by dependencies API lists them, or the message of what failed. */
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

/** A timeline event that sets the ready-for-agent label, or links a blocker. */
const isReadinessEvent = (raw: Raw): boolean =>
  raw["event"] === "labeled"
    ? asRecord(raw["label"])["name"] === READY_LABEL
    : BLOCKER_EVENTS.includes(raw["event"]);

/** The moment of each readiness event, and of each closed blocker's close. */
const momentsOf = (timeline: Raw[], blockers: Raw[]): string[] =>
  [
    ...timeline.filter(isReadinessEvent).map((raw) => when(raw["created_at"])),
    ...blockers.map((raw) =>
      raw["state"] === "closed" ? when(raw["closed_at"]) : undefined,
    ),
  ].filter((moment): moment is string => moment !== undefined);

/** The latest of the moments, as GitHub wrote it, or undefined when there are none. */
const latest = (moments: string[]): string | undefined =>
  moments.reduce<string | undefined>(
    (best, moment) =>
      best === undefined || Date.parse(moment) > Date.parse(best)
        ? moment
        : best,
    undefined,
  );

/**
 * The issue.ready event for one ready issue. Its id names the readiness: the
 * latest ready-for-agent label or blocker link on the timeline. A re-block and
 * a later re-ready therefore get a new id, and a re-poll gets the same one. An
 * issue with no such event yet is named by "created". GitHub posts no event on
 * an issue when its last blocker closes, so the date is the latest of the
 * readiness events and the close of each closed blocker, and falls back to
 * when the issue opened.
 */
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

/** One lap of the ready pass, or as much of it as the ready share of the poll's budget held (#2517). */
export interface ReadyLap {
  events: EventInput[];
  /** The last issue the lap finished, when it stopped short; unset once the lap finished, or when none finished and none had. */
  resume?: number;
  /** Why the lap stopped short, and where the next poll resumes. */
  warning?: string;
}

/** The issues of one lap: those after `after`, lowest number first, then round to `after` itself. */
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

/** The lap cut short by a spent share: what it finished, where it resumes, and the warning that says so. */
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

/** The readiness of one issue: its event, none, or the message of what failed. */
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

/**
 * The issue.ready events for the open ready-for-agent issues that have no open
 * blocker, or the message of what failed. The poll filters out those the ledger
 * already holds. The issues are read in one lap, lowest number first, resuming
 * after `after`: when the runner refuses a call because the ready share of the
 * poll's budget is spent, the lap stops, keeps each issue it finished whole, and
 * names the last as where the next poll resumes (#2517).
 */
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

/** The readiness of each issue of the lap in turn, until the lap ends or the ready share is spent. */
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
