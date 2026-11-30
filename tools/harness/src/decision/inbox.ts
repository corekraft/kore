// The decision inbox (plan 18, #2262; ADR 0191): writes the open owner decisions and the two-way digest into two
// marked blocks of the owner-items issue (#1923). It reads the open shape:decision issues through the graph reader,
// counts what each unblocks, routes each with inboxItemOf, and renders the inbox. The digest window and the digest
// come from inbox-digest.ts. Both blocks go in one block write. It never posts a comment: every gh call it makes is
// a read, and the write is the block writer's. Its side effects go only through the runner.
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { renderInbox, type InboxItem } from "./inbox-render.js";
import {
  digestWindowStart,
  OWNER_ISSUE,
  windowDigest,
  type DigestSource,
  type IssueComment,
  type TwoWayDigest,
} from "./inbox-digest.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { BRIEF_LABEL } from "./post-brief.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";

/** The marked block of the owner-items issue the inbox is written into. */
export const INBOX_BLOCK = "decision-inbox";
/** The marked block of the owner-items issue the folded two-way digest is written into. */
export const DIGEST_BLOCK = "two-way-digest";

export interface DecisionInboxInput {
  /** The `owner/name` every gh call names. */
  readonly repo: string;
  /** The directory gh runs in; never decides the repository. */
  readonly cwd: string;
  /** The owner's login: the only author whose untagged comment starts the digest window. */
  readonly owner: string;
  /** The instant the inbox is read at, as an ISO 8601 time. */
  readonly now: string;
  /** Whether decision-two-way-check is on; with it off a two-way door routes one-way. */
  readonly twoWayOn: boolean;
  /** Renders and returns both blocks without writing them. */
  readonly dryRun: boolean;
  /** The digest's sources from the window's first day on, or the message that says why they cannot be read. */
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
}

export interface InboxRun {
  /** The digest window's first day, as YYYY-MM-DD. */
  readonly since: string;
  /** The inbox block's text. */
  readonly inbox: string;
  readonly digest: TwoWayDigest;
  /** True when both blocks were written; false on a dry run. */
  readonly written: boolean;
}

export type InboxOutcome =
  | { readonly ok: true; readonly run: InboxRun }
  | { readonly ok: false; readonly error: string };

type Read<T> = T | string;

/** The open graph, or the message of the read that failed; a read error that is not the graph's is rethrown. */
async function openGraph(
  runner: Runner,
  repo: string,
): Promise<Read<IssueInput[]>> {
  try {
    return await readGraphIssues(runner, repo, { kind: "open" });
  } catch (error) {
    if (error instanceof GraphReadError) {
      return error.message;
    }
    throw error;
  }
}

/** One issue's title and comments, read with gh, or the message that says what to fix. */
async function readIssue(
  runner: Runner,
  input: DecisionInboxInput,
  issue: number,
): Promise<Read<{ title: string; comments: IssueComment[] }>> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      String(issue),
      "--repo",
      input.repo,
      "--json",
      "title,comments",
    ],
    { cwd: input.cwd },
  );
  if (done.code !== 0) {
    return `gh issue view failed for issue #${issue}: ${done.stderr.trim()}. Check gh auth status and the issue number, then rerun the decision inbox.`;
  }
  const read = issueOf(done.stdout);
  return (
    read ??
    `gh returned output for issue #${issue} that the decision inbox cannot read as its title and comments; rerun the decision inbox, and if it repeats, check the issue with gh issue view ${issue}.`
  );
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/** One comment as the gh JSON gives it; a field it lacks reads as empty. */
function commentOf(raw: unknown): IssueComment {
  const fields = isObj(raw) ? raw : {};
  const author = isObj(fields["author"]) ? fields["author"] : {};
  return {
    login: text(author["login"]),
    body: text(fields["body"]),
    at: text(fields["createdAt"]),
  };
}

/** An issue's title and comments as `gh issue view --json title,comments` prints them, or undefined when unreadable. */
function issueOf(
  stdout: string,
): { title: string; comments: IssueComment[] } | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!isObj(parsed) || !Array.isArray(parsed["comments"])) {
    return undefined;
  }
  return {
    title: text(parsed["title"]),
    comments: parsed["comments"].map(commentOf),
  };
}

/** The open shape:decision issues, in issue order, each with its title, comments and unblock count. */
async function openDecisions(
  runner: Runner,
  input: DecisionInboxInput,
  graph: readonly IssueInput[],
): Promise<Read<OpenDecision[]>> {
  const counted = unblockInputOf(graph);
  const decisions = graph
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
  const out: OpenDecision[] = [];
  for (const issue of decisions) {
    if (issue.createdAt === undefined) {
      return `Issue #${issue.number} has no creation time from GitHub, so its age cannot be shown. Rerun the decision inbox; if it repeats, check the issue with gh issue view ${issue.number}.`;
    }
    const read = await readIssue(runner, input, issue.number);
    if (typeof read === "string") {
      return read;
    }
    out.push({
      issue: issue.number,
      title: read.title,
      opened: issue.createdAt.slice(0, 10),
      labels: issue.labels,
      body: issue.body,
      comments: read.comments.map((comment) => comment.body),
      unblocks: unblockOf(issue.number, counted).dependents.size,
    });
  }
  return out;
}

/** The inbox text and the digest window's first day, read from GitHub, or the message that stops the read. */
async function readBoard(
  runner: Runner,
  input: DecisionInboxInput,
): Promise<Read<{ since: string; inbox: string }>> {
  const graph = await openGraph(runner, input.repo);
  if (typeof graph === "string") {
    return graph;
  }
  const decisions = await openDecisions(runner, input, graph);
  if (typeof decisions === "string") {
    return decisions;
  }
  const owner = await readIssue(runner, input, OWNER_ISSUE);
  if (typeof owner === "string") {
    return owner;
  }
  const items = decisions
    .map((decision) => inboxItemOf(decision, input.twoWayOn))
    .filter((item): item is InboxItem => item !== undefined);
  return {
    since: digestWindowStart(owner.comments, input.owner, input.now),
    inbox: renderInbox({
      today: new Date(Date.parse(input.now)).toISOString().slice(0, 10),
      items,
    }),
  };
}

/**
 * Runs the decision inbox (plan 18, #2262): reads the open decisions and the owner-items issue, renders the
 * inbox and the folded two-way digest of the window that starts at the owner's last untagged comment, and writes
 * both blocks of the owner-items issue in one block write. A dry run renders and returns both without writing.
 * A refusal returns its message, and nothing is written.
 */
export async function runDecisionInbox(
  runner: Runner,
  input: DecisionInboxInput,
): Promise<InboxOutcome> {
  if (Number.isNaN(Date.parse(input.now))) {
    return {
      ok: false,
      error: `The inbox time "${input.now}" is not an ISO 8601 time, so the digest window and the ages cannot be counted. Pass the current time, such as new Date().toISOString(), then rerun.`,
    };
  }
  const board = await readBoard(runner, input);
  if (typeof board === "string") {
    return { ok: false, error: board };
  }
  const digest = await windowDigest(runner, input, board.since);
  if (typeof digest === "string") {
    return { ok: false, error: digest };
  }
  const run = { since: board.since, inbox: board.inbox, digest };
  if (input.dryRun) {
    return { ok: true, run: { ...run, written: false } };
  }
  const written = await writeIssueBlocks(
    runner,
    { repo: input.repo, issue: OWNER_ISSUE, cwd: input.cwd },
    [
      { name: INBOX_BLOCK, content: board.inbox },
      { name: DIGEST_BLOCK, content: digest.folded },
    ],
  );
  if (!written.ok) {
    return { ok: false, error: written.error };
  }
  return { ok: true, run: { ...run, written: true } };
}
