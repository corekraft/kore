import type { Fetch } from "./ingest.js";
import type { TicketFact, TicketFacts, TicketState } from "./plan-reader.js";

export interface PlanTicketRead {
  token: string | undefined;
  fetch: Fetch;
  warn?: (line: string) => void;
}

const API = "https://api.github.com";
const REPO_OWNER = "corekraft";
const REPO_NAME = "kore";
const ACCEPT = "application/vnd.github+json";
const BLOCKED_BY_PAGE_LIMIT = 5;
const PAGE_LIMIT_REASON = `GitHub listed more than ${BLOCKED_BY_PAGE_LIMIT} pages of blocked-by links, the most one read follows (BLOCKED_BY_PAGE_LIMIT in tools/harness/src/cockpit/plan-tickets.ts)`;
const MAX_ISSUES_IN_FLIGHT = 8;
const REQUEST_LIMIT_MS = 10_000;
const READ_LIMIT_MS = 60_000;
const ISSUE_LINK =
  /https:\/\/github\.com\/([^\s/)]+)\/([^\s/)]+)\/issues\/(\d+)/g;

interface IssueLink {
  url: string;
  owner: string;
  repo: string;
  number: number;
}

type Fail = { ok: false; reason: string; timedOut: boolean };
type Reply = { ok: true; body: unknown; next: string | null } | Fail;
type StateRead = { ok: true; state: TicketState } | Fail;
type BlockersRead = { ok: true; links: string[] } | Fail;
type Outcome = [IssueLink, StateRead, BlockersRead];
type BlockerState = { map: Map<string, IssueLink>; seen: Set<string> };

export async function ticketFactsOf(
  planTexts: readonly string[],
  input: PlanTicketRead,
): Promise<TicketFacts> {
  const warn = input.warn ?? (() => undefined);
  const facts = new Map<string, TicketFact>();
  const blockers = new Map<string, IssueLink>();
  const links = issueLinksOf(planTexts);
  const requested = new Set(links.map((link) => link.url));
  const deadline = Date.now() + READ_LIMIT_MS;
  const outcomes = await inFlightOf(links, (link) =>
    readLinkOf(link, input, deadline, true),
  );
  const timedOut = new Set<string>();
  const notices: string[] = [];
  const blockerState = { map: blockers, seen: requested };
  applyOutcomes(outcomes, facts, notices, timedOut, blockerState);
  const blockerOutcomes = await inFlightOf([...blockers], ([url, link]) =>
    readLinkOf({ ...link, url }, input, deadline, false),
  );
  applyOutcomes(blockerOutcomes, facts, notices, timedOut);
  if (timedOut.size > 0) {
    notices.push(timeLimitNotice(timedOut.size));
  }
  notices.forEach((line) => warn(line));
  return facts;
}

function applyOutcomes(
  outcomes: readonly Outcome[],
  facts: Map<string, TicketFact>,
  notices: string[],
  timedOut: Set<string>,
  blockerState?: BlockerState,
): void {
  for (const [link, state, blockers] of outcomes) {
    if (!state.ok) {
      recordFailure(link, state, notices, timedOut, issueFailure);
      continue;
    }
    if (!blockers.ok) {
      facts.set(link.url, { state: state.state, blockedBy: null });
      recordFailure(link, blockers, notices, timedOut, blockersFailure);
      continue;
    }
    facts.set(link.url, { state: state.state, blockedBy: blockers.links });
    if (blockerState === undefined) {
      continue;
    }
    for (const url of blockers.links) {
      if (!blockerState.seen.has(url)) {
        blockerState.map.set(url, parseCanonical(url, link));
      }
    }
  }
}

function recordFailure(
  link: IssueLink,
  failure: Fail,
  notices: string[],
  timedOut: Set<string>,
  notice: (issue: number, reason: string) => string,
): void {
  if (failure.timedOut) {
    timedOut.add(link.url);
  } else {
    notices.push(notice(link.number, failure.reason));
  }
}

async function inFlightOf<Item, Result>(
  items: readonly Item[],
  read: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for (let start = 0; start < items.length; start += MAX_ISSUES_IN_FLIGHT) {
    const batch = items.slice(start, start + MAX_ISSUES_IN_FLIGHT);
    results.push(...(await Promise.all(batch.map((item) => read(item)))));
  }
  return results;
}

async function readLinkOf(
  link: IssueLink,
  input: PlanTicketRead,
  deadline: number,
  withBlockers: boolean,
): Promise<Outcome> {
  const state = await stateOfLink(link, input, deadline);
  if (!state.ok) {
    return [link, state, { ok: true, links: [] }];
  }
  const blockers: BlockersRead = withBlockers
    ? await blockedByOf(link, input, deadline)
    : { ok: true, links: [] };
  return [link, state, blockers];
}

function issueLinksOf(planTexts: readonly string[]): IssueLink[] {
  const found = new Map<string, IssueLink>();
  for (const text of planTexts) {
    for (const match of text.matchAll(ISSUE_LINK)) {
      const [url = "", owner = "", repo = "", numberText = ""] = match;
      if (owner !== REPO_OWNER || repo !== REPO_NAME) {
        continue;
      }
      const number = Number(numberText);
      if (!found.has(url)) {
        found.set(url, { url, owner, repo, number });
      }
    }
  }
  return [...found.values()];
}

function parseCanonical(url: string, link: IssueLink): IssueLink {
  const number = Number(/\/(\d+)$/u.exec(url)?.[1]);
  return { url, owner: link.owner, repo: link.repo, number };
}

async function stateOfLink(
  link: IssueLink,
  input: PlanTicketRead,
  deadline: number,
): Promise<StateRead> {
  const url = `${API}/repos/${link.owner}/${link.repo}/issues/${link.number}`;
  const reply = await get(input, url, deadline);
  if (!reply.ok) {
    return reply;
  }
  const state = stateOf(reply.body);
  return state.ok ? state : failed(state.reason);
}

function stateOf(
  body: unknown,
): { ok: true; state: TicketState } | { ok: false; reason: string } {
  const fields = record(body);
  const state = fields?.["state"];
  const reason = fields?.["state_reason"];
  if (state === "open") {
    return { ok: true, state: "open" };
  }
  if (state === "closed") {
    if (reason === "completed") {
      return { ok: true, state: "completed" };
    }
    if (reason === "not_planned" || reason === "duplicate") {
      return { ok: true, state: "not_planned" };
    }
    return { ok: false, reason: "the closed answer has no state reason" };
  }
  return { ok: false, reason: "the answer has no state" };
}

async function blockedByOf(
  link: IssueLink,
  input: PlanTicketRead,
  deadline: number,
): Promise<BlockersRead> {
  const urls: string[] = [];
  let url: string | null =
    `${API}/repos/${link.owner}/${link.repo}/issues/${link.number}/dependencies/blocked_by`;
  let pages = 0;
  while (url !== null) {
    if (!url.startsWith(`${API}/`)) {
      return failed(`the next page link does not start with ${API}/`);
    }
    if (pages >= BLOCKED_BY_PAGE_LIMIT) {
      return failed(PAGE_LIMIT_REASON);
    }
    const reply = await get(input, url, deadline);
    if (!reply.ok) {
      return reply;
    }
    pages += 1;
    const links = blockerUrlsOf(reply.body, link.owner, link.repo);
    if (!links.ok) {
      return failed(links.reason);
    }
    urls.push(...links.links);
    url = reply.next;
  }
  return { ok: true, links: urls };
}

function failed(reason: string, timedOut = false): Fail {
  return { ok: false, reason, timedOut };
}

function issueFailure(issue: number, reason: string): string {
  return `Could not read issue #${issue} from GitHub (${reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function blockersFailure(issue: number, reason: string): string {
  return `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function timeLimitNotice(count: number): string {
  return `Could not read ${count} plan ticket${count === 1 ? "" : "s"} from GitHub within the 10 s request limit or the 60 s read limit. The plan uses the tick box of each ticket whose state was not read, and a ticket whose blocked-by links were not read keeps its state with blocked-by links unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function blockerUrlsOf(
  body: unknown,
  owner: string,
  repo: string,
): BlockersRead {
  if (!Array.isArray(body)) {
    return failed("the answer is not a list");
  }
  const urls: string[] = [];
  for (const item of body) {
    const number = record(item)?.["number"];
    if (typeof number !== "number") {
      return failed("a blocked-by entry has no number");
    }
    urls.push(`https://github.com/${owner}/${repo}/issues/${number}`);
  }
  return { ok: true, links: urls };
}

async function get(
  input: PlanTicketRead,
  url: string,
  deadline: number,
): Promise<Reply> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    return failed("the 60 s read limit was reached", true);
  }
  const limit = Math.min(REQUEST_LIMIT_MS, remaining);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Reply>((resolve) => {
    timer = setTimeout(() => {
      resolve(failed("the time limit was reached", true));
      controller.abort();
    }, limit);
  });
  try {
    return await Promise.race([rawGet(input, url, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function rawGet(
  input: PlanTicketRead,
  url: string,
  signal: AbortSignal,
): Promise<Reply> {
  const headers =
    input.token === undefined
      ? { accept: ACCEPT }
      : { accept: ACCEPT, authorization: `Bearer ${input.token}` };
  try {
    const response = await input.fetch(url, { headers, signal });
    if (response.status !== 200) {
      return failed(`status ${response.status}`);
    }
    const body: unknown = await response.json().catch(() => null);
    const next = nextLinkOf(response.headers.get("link"));
    return { ok: true, body, next };
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
}

function nextLinkOf(header: string | null): string | null {
  for (const part of header?.split(/,\s*(?=<)/u) ?? []) {
    const match = /^\s*<([^>]+)>\s*;\s*(.*)$/u.exec(part);
    if (match === null) {
      continue;
    }
    const rel = /(?:^|;)\s*rel=(?:"([^"]*)"|([^;\s]*))/u.exec(match[2] ?? "");
    if ((rel?.[1] ?? rel?.[2] ?? "").split(/\s+/u).includes("next")) {
      return match[1] ?? "";
    }
  }
  return null;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
