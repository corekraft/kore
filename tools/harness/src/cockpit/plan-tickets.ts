import type { Fetch } from "./ingest.js";
import type { TicketFact, TicketFacts } from "./plan-reader.js";
import {
  aliasFailureReason,
  blockersOf,
  errorMessages,
  errorsOf,
  record,
  requestBatch,
  stateOf,
  type BlockerFact,
  type Fail,
} from "./plan-tickets-graphql.js";

export interface PlanTicketRead {
  token: string | undefined;
  fetch: Fetch;
  warn?: (line: string) => void;
}

const REPO_OWNER = "corekraft";
const REPO_NAME = "kore";
const BATCH_LIMIT = 50;
const READ_LIMIT_MS = 60_000;
const ISSUE_LINK =
  /https:\/\/github\.com\/([^\s/)]+)\/([^\s/)]+)\/issues\/(\d+)/g;

interface IssueLink {
  url: string;
  number: number;
}

interface ReadState {
  facts: Map<string, TicketFact>;
  notices: string[];
  requested: ReadonlySet<string>;
  timedOut: string[];
  failedTickets: number[];
  failedReasons: string[];
  stoppedReason?: string;
}

export async function ticketFactsOf(
  planTexts: readonly string[],
  input: PlanTicketRead,
): Promise<TicketFacts> {
  const links = issueLinksOf(planTexts);
  const state = readStateOf(links);
  const deadline = Date.now() + READ_LIMIT_MS;
  for (let start = 0; start < links.length; start += BATCH_LIMIT) {
    await readBatchOf(
      links.slice(start, start + BATCH_LIMIT),
      input,
      deadline,
      state,
    );
  }
  const notices = noticesOf(state);
  const warn = input.warn ?? (() => undefined);
  notices.forEach((line) => warn(line));
  return state.facts;
}

function readStateOf(links: readonly IssueLink[]): ReadState {
  return {
    facts: new Map(),
    notices: [],
    requested: new Set(links.map((link) => link.url)),
    timedOut: [],
    failedTickets: [],
    failedReasons: [],
  };
}

async function readBatchOf(
  batch: readonly IssueLink[],
  input: PlanTicketRead,
  deadline: number,
  state: ReadState,
): Promise<void> {
  if (state.stoppedReason !== undefined) {
    failTicketsOf(batch, state.stoppedReason, state);
    return;
  }
  const reply = await requestBatch(
    batch.map((link) => link.number),
    input,
    deadline,
  );
  if (!reply.ok) {
    reportReplyFailure(batch, reply, state);
    return;
  }
  const body = record(reply.body);
  const errors = errorsOf(body);
  const repository = record(record(body?.["data"])?.["repository"]);
  if (repository === undefined) {
    stopOnAnswer(batch, errors, state);
    return;
  }
  batch.forEach((link, index) =>
    applyTicket(link, `issue${index}`, repository, errors, state),
  );
}

function reportReplyFailure(
  batch: readonly IssueLink[],
  reply: Fail,
  state: ReadState,
): void {
  if (reply.timedOut) {
    state.timedOut.push(...batch.map((link) => link.url));
    return;
  }
  state.stoppedReason = reply.reason;
  failTicketsOf(batch, reply.reason, state);
}

function stopOnAnswer(
  batch: readonly IssueLink[],
  errors: readonly Record<string, unknown>[],
  state: ReadState,
): void {
  const reason = errorMessages(errors) ?? "the answer has no repository";
  state.stoppedReason = reason;
  failTicketsOf(batch, reason, state);
}

function failTicketsOf(
  batch: readonly IssueLink[],
  reason: string,
  state: ReadState,
): void {
  state.failedTickets.push(...batch.map((link) => link.number));
  if (!state.failedReasons.includes(reason)) {
    state.failedReasons.push(reason);
  }
}

function applyTicket(
  link: IssueLink,
  alias: string,
  repository: Record<string, unknown>,
  errors: readonly Record<string, unknown>[],
  state: ReadState,
): void {
  const raw = repository[alias];
  if (raw === null || raw === undefined) {
    const reason =
      aliasFailureReason(errors, alias) ?? "the answer has no issue";
    state.notices.push(issueFailure(link.number, reason));
    return;
  }
  const fields = record(raw);
  if (fields === undefined) {
    state.notices.push(issueFailure(link.number, "the answer has no issue"));
    return;
  }
  const stateRead = stateOf(fields);
  if (!stateRead.ok) {
    state.notices.push(issueFailure(link.number, stateRead.reason));
    return;
  }
  const blockers = blockersOf(fields);
  if (!blockers.ok) {
    state.facts.set(link.url, { state: stateRead.state, blockedBy: null });
    state.notices.push(blockersFailure(link.number, blockers.reason));
    return;
  }
  state.facts.set(link.url, {
    state: stateRead.state,
    blockedBy: blockers.links,
  });
  addBlockerFacts(blockers.facts, state);
}

function addBlockerFacts(
  facts: readonly BlockerFact[],
  state: ReadState,
): void {
  for (const fact of facts) {
    if (!state.requested.has(fact.url)) {
      state.facts.set(fact.url, { state: fact.state, blockedBy: [] });
    }
  }
}

function issueLinksOf(planTexts: readonly string[]): IssueLink[] {
  const found = new Map<string, IssueLink>();
  for (const text of planTexts) {
    for (const match of text.matchAll(ISSUE_LINK)) {
      const [url = "", owner = "", repo = "", numberText = ""] = match;
      if (owner !== REPO_OWNER || repo !== REPO_NAME) {
        continue;
      }
      if (!found.has(url)) {
        found.set(url, { url, number: Number(numberText) });
      }
    }
  }
  return [...found.values()];
}

function issueFailure(issue: number, reason: string): string {
  return `Could not read issue #${issue} from GitHub (${reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function blockersFailure(issue: number, reason: string): string {
  return `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function requestFailureNotice(
  numbers: readonly number[],
  reasons: readonly string[],
): string {
  const reason = [...new Set(reasons)].join("; ");
  if (numbers.length === 1) {
    return issueFailure(numbers[0] ?? 0, reason);
  }
  return `Could not read ${numbers.length} plan tickets from GitHub (${reason}). The plan uses the tick box of each of those tickets instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function timeLimitNotice(count: number): string {
  return `Could not read ${count} plan ticket${count === 1 ? "" : "s"} from GitHub within the 10 s request limit or the 60 s read limit. The plan uses the tick box of each ticket whose state was not read, and a ticket whose blocked-by links were not read keeps its state with blocked-by links unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function noticesOf(state: ReadState): string[] {
  const notices = [...state.notices];
  if (state.failedTickets.length > 0) {
    notices.push(requestFailureNotice(state.failedTickets, state.failedReasons));
  }
  if (state.timedOut.length > 0) {
    notices.push(timeLimitNotice(state.timedOut.length));
  }
  return notices;
}
