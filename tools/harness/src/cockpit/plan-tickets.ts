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
const ISSUE_LINK =
  /https:\/\/github\.com\/([^\s/)]+)\/([^\s/)]+)\/issues\/(\d+)/g;

interface IssueLink {
  url: string;
  owner: string;
  repo: string;
  number: number;
}

type Reply =
  | { ok: true; body: unknown; next: string | null }
  | { ok: false; reason: string };
type StateRead =
  { ok: true; state: TicketState } | { ok: false; reason: string };

export async function ticketFactsOf(
  planTexts: readonly string[],
  input: PlanTicketRead,
): Promise<TicketFacts> {
  const warn = input.warn ?? (() => undefined);
  const facts = new Map<string, TicketFact>();
  const requested = new Set<string>();
  const blockers = new Map<string, IssueLink>();
  for (const link of issueLinksOf(planTexts)) {
    requested.add(link.url);
    const state = await stateOfLink(link, input, warn);
    if (state === null) {
      continue;
    }
    const links = await blockedByOf(link, input, warn);
    facts.set(link.url, { state, blockedBy: links });
    if (links === null) {
      continue;
    }
    for (const blocked of links) {
      if (!requested.has(blocked)) {
        blockers.set(blocked, parseCanonical(blocked, link));
      }
    }
  }
  for (const [url, link] of blockers) {
    if (requested.has(url)) {
      continue;
    }
    requested.add(url);
    const state = await stateOfLink(link, input, warn);
    if (state !== null) {
      facts.set(url, { state, blockedBy: [] });
    }
  }
  return facts;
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
  warn: (line: string) => void,
): Promise<TicketState | null> {
  const reply = await get(
    input,
    `${API}/repos/${link.owner}/${link.repo}/issues/${link.number}`,
  );
  if (!reply.ok) {
    warn(
      `Could not read issue #${link.number} from GitHub (${reply.reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`,
    );
    return null;
  }
  const state = stateOf(reply.body);
  if (!state.ok) {
    warn(
      `Could not read issue #${link.number} from GitHub (${state.reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`,
    );
    return null;
  }
  return state.state;
}

function stateOf(body: unknown): StateRead {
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
  warn: (line: string) => void,
): Promise<string[] | null> {
  const urls: string[] = [];
  let url: string | null =
    `${API}/repos/${link.owner}/${link.repo}/issues/${link.number}/dependencies/blocked_by`;
  let pages = 0;
  while (url !== null) {
    if (!url.startsWith(`${API}/`)) {
      warn(
        blockersFailure(
          link.number,
          `the next page link does not start with ${API}/`,
        ),
      );
      return null;
    }
    if (pages >= BLOCKED_BY_PAGE_LIMIT) {
      warn(
        blockersFailure(
          link.number,
          `GitHub listed more than ${BLOCKED_BY_PAGE_LIMIT} pages of blocked-by links, the most one read follows (BLOCKED_BY_PAGE_LIMIT in tools/harness/src/cockpit/plan-tickets.ts)`,
        ),
      );
      return null;
    }
    const reply = await get(input, url);
    if (!reply.ok) {
      warn(blockersFailure(link.number, reply.reason));
      return null;
    }
    pages += 1;
    const links = blockerUrlsOf(
      reply.body,
      link.owner,
      link.repo,
      link.number,
      warn,
    );
    if (links === null) {
      return null;
    }
    urls.push(...links);
    url = reply.next;
  }
  return urls;
}

function blockersFailure(issue: number, reason: string): string {
  return `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;
}

function blockerUrlsOf(
  body: unknown,
  owner: string,
  repo: string,
  issue: number,
  warn: (line: string) => void,
): string[] | null {
  if (!Array.isArray(body)) {
    warn(blockersFailure(issue, "the answer is not a list"));
    return null;
  }
  const urls: string[] = [];
  for (const item of body) {
    const number = record(item)?.["number"];
    if (typeof number !== "number") {
      warn(blockersFailure(issue, "a blocked-by entry has no number"));
      return null;
    }
    urls.push(`https://github.com/${owner}/${repo}/issues/${number}`);
  }
  return urls;
}

async function get(input: PlanTicketRead, url: string): Promise<Reply> {
  const headers: Record<string, string> = { accept: ACCEPT };
  if (input.token !== undefined) {
    headers.authorization = `Bearer ${input.token}`;
  }
  try {
    const response = await input.fetch(url, { headers });
    if (response.status !== 200) {
      return { ok: false, reason: `status ${response.status}` };
    }
    const body: unknown = await response.json().catch(() => null);
    return {
      ok: true,
      body,
      next: nextLinkOf(response.headers.get("link")),
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

function nextLinkOf(header: string | null): string | null {
  if (header === null) {
    return null;
  }
  for (const part of header.split(/,\s*(?=<)/u)) {
    const match = /^\s*<([^>]+)>\s*;\s*(.*)$/u.exec(part);
    if (match === null) {
      continue;
    }
    const url = match[1] ?? "";
    const rel = /(?:^|;)\s*rel=(?:"([^"]*)"|([^;\s]*))/u.exec(match[2] ?? "");
    const value = rel?.[1] ?? rel?.[2] ?? "";
    if (value.split(/\s+/u).includes("next")) {
      return url;
    }
  }
  return null;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
