// The open owner decisions the inbox lists (plan 18, #2262; #2232): each open shape:decision issue, read with its title
// and comments, counted for what it unblocks, and held back by the inbox re-check when its Resume state is stale
// against main. Every gh call here is a read.
import type { IssueInput, ResumeComment } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import type { IssueComment } from "./inbox-digest.js";
import { briefRecheck, type HeldBrief } from "./inbox-recheck.js";
import type { OpenDecision } from "./inbox-route.js";
import { BRIEF_LABEL } from "./post-brief.js";

/** A read that succeeded, or the message that says what to fix. */
export type Read<T> = T | string;

/** The repository a gh read names and the directory it runs in. */
export interface ReadWhere {
  readonly repo: string;
  readonly cwd: string;
}

/** The open decisions the inbox lists, and the briefs the re-check held back from them. */
export interface OpenBoard {
  readonly open: OpenDecision[];
  readonly held: HeldBrief[];
}

/** A comment as gh reads it: its author, body and time, with the id its URL names (0 when gh gives no URL). */
export type Commented = IssueComment & ResumeComment;

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/** The comment id a comment URL ends with, or 0 when there is none; the id only names a comment in a message. */
function idOf(url: unknown): number {
  const id = /issuecomment-(\d+)$/.exec(text(url))?.[1];
  return id === undefined ? 0 : Number(id);
}

/** One comment as the gh JSON gives it; a field it lacks reads as empty. */
function commentOf(raw: unknown): Commented {
  const fields = isObj(raw) ? raw : {};
  const author = isObj(fields["author"]) ? fields["author"] : {};
  return {
    id: idOf(fields["url"]),
    login: text(author["login"]),
    body: text(fields["body"]),
    at: text(fields["createdAt"]),
  };
}

/**
 * The link to a comment on an issue, by the id its URL names; the issue's own link when the comment has no id
 * (gh gave it no URL, so the id is 0).
 */
function linkOf(repo: string, issue: number, id: number): string {
  const issueUrl = `https://github.com/${repo}/issues/${issue}`;
  return id === 0 ? issueUrl : `${issueUrl}#issuecomment-${id}`;
}

/** An issue's title and comments as `gh issue view --json title,comments` prints them, or undefined when unreadable. */
function issueOf(
  stdout: string,
): { title: string; comments: Commented[] } | undefined {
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

/** One issue's title and comments, read with gh, or the message that says what to fix. */
export async function readIssue(
  runner: Runner,
  where: ReadWhere,
  issue: number,
): Promise<Read<{ title: string; comments: Commented[] }>> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      String(issue),
      "--repo",
      where.repo,
      "--json",
      "title,comments",
    ],
    { cwd: where.cwd },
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

/**
 * The open shape:decision issues, in issue order, each with its title, comments and unblock count. With main given
 * (the inbox re-check is on), a brief whose Resume state is stale is held back instead of listed; a brief whose
 * Resume state cannot be read refuses the whole read.
 */
export async function openDecisions(
  runner: Runner,
  where: ReadWhere,
  graph: readonly IssueInput[],
  main: string | undefined,
): Promise<Read<OpenBoard>> {
  const counted = unblockInputOf(graph);
  const decisions = graph
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
  const open: OpenDecision[] = [];
  const held: HeldBrief[] = [];
  for (const issue of decisions) {
    if (issue.createdAt === undefined) {
      return `Issue #${issue.number} has no creation time from GitHub, so its age cannot be shown. Rerun the decision inbox; if it repeats, check the issue with gh issue view ${issue.number}.`;
    }
    const read = await readIssue(runner, where, issue.number);
    if (typeof read === "string") {
      return read;
    }
    if (main !== undefined) {
      const checked = await briefRecheck(issue.number, read.comments, main);
      if (!checked.ok) {
        return checked.error;
      }
      if (checked.value !== undefined) {
        held.push(checked.value);
        continue;
      }
    }
    open.push({
      issue: issue.number,
      title: read.title,
      opened: issue.createdAt.slice(0, 10),
      labels: issue.labels,
      body: issue.body,
      comments: read.comments.map((comment) => ({
        body: comment.body,
        at: comment.at,
        url: linkOf(where.repo, issue.number, comment.id),
      })),
      unblocks: unblockOf(issue.number, counted).dependents.size,
    });
  }
  return { open, held };
}
