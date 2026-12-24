import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import {
  asRecord,
  count,
  json,
  pagesUpTo,
  when,
  type Raw,
} from "./github-gh.js";
import type { EventInput } from "./schema.js";

export const APPROVED_MARKER = "<!-- harness:auto-approved -->";
export const REFUSED_MARKER = "<!-- harness:left-for-person -->";

const PR_PAGE = 100;
const SEARCH_CAP = 1000;
const MAX_PR_PAGES = SEARCH_CAP / PR_PAGE;
const REVIEWS_PAGE = 100;

const PR_QUERY = `query($q: String!, $after: String) { search(query: $q, type: ISSUE, first: ${PR_PAGE}, after: $after) { issueCount pageInfo { hasNextPage endCursor } nodes { ... on PullRequest { number updatedAt reviews(last: ${REVIEWS_PAGE}) { totalCount nodes { id author { login } submittedAt } } } } } }`;

const UNREADABLE =
  "gh pull request search did not print the search the poll reads; the gh version may have changed its output.";

interface PrPage {
  nodes: Raw[];
  issueCount: number;
  next: string | undefined;
}

async function prPage(
  runner: Runner,
  search: string,
  after: string | undefined,
): Promise<PrPage | string> {
  const answer = await json(runner, "pull request search", [
    "api",
    "graphql",
    "-f",
    `query=${PR_QUERY}`,
    "-f",
    `q=${search}`,
    ...(after === undefined ? [] : ["-f", `after=${after}`]),
  ]);
  if (typeof answer === "string") {
    return answer;
  }
  const found = asRecord(asRecord(asRecord(answer)["data"])["search"]);
  const nodes = found["nodes"];
  const issueCount = found["issueCount"];
  if (
    !Array.isArray(nodes) ||
    typeof issueCount !== "number" ||
    !Number.isSafeInteger(issueCount) ||
    issueCount < 0
  ) {
    return UNREADABLE;
  }
  const pageInfo = asRecord(found["pageInfo"]);
  const next = pageInfo["endCursor"];
  if (pageInfo["hasNextPage"] !== true) {
    return { nodes: nodes.map(asRecord), issueCount, next: undefined };
  }
  return typeof next === "string" && next !== ""
    ? { nodes: nodes.map(asRecord), issueCount, next }
    : UNREADABLE;
}

function searchCapped(read: Raw[], total: number, since?: string): string {
  const oldest =
    when(read.at(-1)?.["updatedAt"]) ?? "the oldest pull request it read";
  const unread =
    since === undefined ? `before ${oldest}` : `from ${since} to ${oldest}`;
  const again =
    since === undefined
      ? "a --since that reaches back past them"
      : `--since ${since}`;
  return `gh pull request search reached back only to ${oldest} after ${read.length} of the ${total} pull requests it counts, the most GitHub search returns (SEARCH_CAP in github-owner-actions.ts). What it read is recorded. Reviews on pull requests last updated ${unread} stay unrecorded under this bound, by design. To record them, split the search by updated date in github-owner-actions.ts and poll once more with ${again}.`;
}

function reviewsCut(pr: Raw): string[] {
  const reviews = asRecord(pr["reviews"]);
  const total = reviews["totalCount"];
  const read = Array.isArray(reviews["nodes"]) ? reviews["nodes"].length : 0;
  return typeof total === "number" && total > read
    ? [
        `Pull request #${String(pr["number"])} has ${total} reviews and the search reads its newest ${REVIEWS_PAGE} (REVIEWS_PAGE in github-owner-actions.ts), so its ${total - read} older ones stay unrecorded. To record them, read that pull request's reviews in pages.`,
      ]
    : [];
}

async function pullRequests(
  runner: Runner,
  repo: string,
  since?: string,
): Promise<{ prs: Raw[]; warnings: string[] } | string> {
  const search = `repo:${repo} is:pr${since === undefined ? "" : ` updated:>=${since}`} sort:updated-desc`;
  const byNumber = new Map<unknown, Raw>();
  let total = 0;
  let after: string | undefined;
  for (let page = 1; page <= MAX_PR_PAGES; page++) {
    const got = await prPage(runner, search, after);
    if (typeof got === "string") {
      return got;
    }
    for (const pr of got.nodes) {
      byNumber.set(pr["number"] ?? pr, pr);
    }
    total = got.issueCount;
    after = got.next;
    if (after === undefined) {
      break;
    }
  }
  const prs = [...byNumber.values()];
  const capped =
    after !== undefined || total > prs.length
      ? [searchCapped(prs, total, since)]
      : [];
  return { prs, warnings: [...capped, ...prs.flatMap(reviewsCut)] };
}

interface Sources {
  comments: Raw[];
  events: Raw[];
  prs: Raw[];
  warnings: string[];
}

async function fetchSources(
  runner: Runner,
  repo: string,
  since?: string,
): Promise<Sources | string> {
  const comments = await pagesUpTo(
    runner,
    "api issues/comments",
    `repos/${repo}/issues/comments?sort=created&direction=desc${since === undefined ? "" : `&since=${since}`}`,
    since,
  );
  if (typeof comments === "string") {
    return comments;
  }
  const events = await pagesUpTo(
    runner,
    "api issues/events",
    `repos/${repo}/issues/events`,
    since,
  );
  if (typeof events === "string") {
    return events;
  }
  const prs = await pullRequests(runner, repo, since);
  if (typeof prs === "string") {
    return prs;
  }
  return {
    comments: comments.entries,
    events: events.entries,
    prs: prs.prs,
    warnings: [comments.warning, events.warning, ...prs.warnings].filter(
      (w) => w !== undefined,
    ),
  };
}

const issueNumber = (url: unknown) =>
  count(Number(/\/issues\/(\d+)$/.exec(String(url))?.[1]));

function ownerEvents(
  { comments, events, prs }: Sources,
  owner: string,
): EventInput[] {
  const out: EventInput[] = [];
  const bodyOf = (c: Raw) => (typeof c["body"] === "string" ? c["body"] : "");
  const agentMade = (c: Raw) =>
    bodyOf(c).startsWith(APPROVED_MARKER) ||
    bodyOf(c).startsWith(REFUSED_MARKER);
  const autoApproved = new Set(
    comments
      .filter((c) => bodyOf(c).startsWith(APPROVED_MARKER))
      .map((c) => issueNumber(c["issue_url"])),
  );
  const agentLabel = (e: Raw) =>
    e["event"] === "labeled" &&
    asRecord(e["label"])["name"] === "ready-for-agent" &&
    autoApproved.has(count(asRecord(e["issue"])["number"]));
  const add = (
    id: string,
    login: unknown,
    at: unknown,
    number: number | undefined,
    kind: "owner.action" | "owner.replied" = "owner.action",
  ) => {
    const time = when(at);
    if (login === owner && time !== undefined && number !== undefined) {
      out.push({ id, source: "github", kind, occurredAt: time, number });
    }
  };
  for (const c of comments.filter((each) => !agentMade(each))) {
    const id = String(c["id"]);
    const login = asRecord(c["user"])["login"];
    const number = issueNumber(c["issue_url"]);
    add(`github:owner.action:comment:${id}`, login, c["created_at"], number);
    if (readSender(bodyOf(c)) === undefined) {
      add(
        `github:owner.replied:comment:${id}`,
        login,
        c["created_at"],
        number,
        "owner.replied",
      );
    }
  }
  for (const e of events.filter((each) => !agentLabel(each))) {
    add(
      `github:owner.action:event:${String(e["id"])}`,
      asRecord(e["actor"])["login"],
      e["created_at"],
      count(asRecord(e["issue"])["number"]),
    );
  }
  for (const pr of prs) {
    const reviews = asRecord(pr["reviews"])["nodes"];
    for (const r of Array.isArray(reviews) ? reviews : []) {
      const review = asRecord(r);
      add(
        `github:owner.action:review:${String(review["id"])}`,
        asRecord(review["author"])["login"],
        review["submittedAt"],
        count(pr["number"]),
      );
    }
  }
  return out;
}

export type CommentFilter = (comments: Raw[], what: string) => Raw[] | string;

export async function fromActions(
  runner: Runner,
  repo: string,
  owner: string,
  keep: CommentFilter,
  since?: string,
): Promise<{ events: EventInput[]; warnings: string[] } | string> {
  const sources = await fetchSources(runner, repo, since);
  if (typeof sources === "string") {
    return sources;
  }
  const comments = keep(sources.comments, "the repository's issue comments");
  if (typeof comments === "string") {
    return comments;
  }
  return {
    events: ownerEvents({ ...sources, comments }, owner),
    warnings: sources.warnings,
  };
}
