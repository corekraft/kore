import type { IssueInput, ResumeComment } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import type { IssueComment } from "./inbox-digest.js";
import { briefRecheck, type HeldBrief } from "./inbox-recheck.js";
import type { OpenDecision } from "./inbox-route.js";
import { BRIEF_LABEL } from "./post-brief.js";
import type { CarriedOf } from "./verdict-carry.js";

export type Read<T> = T | string;

export interface ReadWhere {
  readonly repo: string;
  readonly cwd: string;
  readonly carriedOf?: CarriedOf | undefined;
  readonly authored?:
    ((issue: number) => Promise<Read<Commented[]>>) | undefined;
}

export interface OpenBoard {
  readonly open: OpenDecision[];
  readonly held: HeldBrief[];
}

export type Commented = IssueComment & ResumeComment;

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

function idOf(url: unknown): number {
  const id = /issuecomment-(\d+)$/.exec(text(url))?.[1];
  return id === undefined ? 0 : Number(id);
}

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

function linkOf(repo: string, issue: number, id: number): string {
  const issueUrl = `https://github.com/${repo}/issues/${issue}`;
  return id === 0 ? issueUrl : `${issueUrl}#issuecomment-${id}`;
}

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

function titleOf(stdout: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (!isObj(parsed) || typeof parsed["title"] !== "string") {
      return undefined;
    }
    return parsed["title"];
  } catch {
    return undefined;
  }
}

function unreadableTitle(issue: number): string {
  return `gh returned output for issue #${issue} that the decision inbox cannot read as its title and comments; rerun the decision inbox, and if it repeats, check the issue with gh issue view ${issue}.`;
}

async function readAuthored(
  runner: Runner,
  where: ReadWhere,
  authored: (issue: number) => Promise<Read<Commented[]>>,
  issue: number,
): Promise<Read<{ title: string; comments: Commented[] }>> {
  const done = await runner.run(
    "gh",
    ["issue", "view", String(issue), "--repo", where.repo, "--json", "title"],
    { cwd: where.cwd },
  );
  if (done.code !== 0) {
    return `gh issue view failed for issue #${issue}: ${done.stderr.trim()}. Check gh auth status and the issue number, then rerun the decision inbox.`;
  }
  const title = titleOf(done.stdout);
  if (title === undefined) {
    return unreadableTitle(issue);
  }
  const comments = await authored(issue);
  return typeof comments === "string" ? comments : { title, comments };
}

export async function readIssue(
  runner: Runner,
  where: ReadWhere,
  issue: number,
): Promise<Read<{ title: string; comments: Commented[] }>> {
  if (where.authored !== undefined) {
    return readAuthored(runner, where, where.authored, issue);
  }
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
    const carried = await where.carriedOf?.(issue.number);
    if (carried && "error" in carried) {
      return carried.error;
    }
    open.push({
      ...(carried?.value && { carried: carried.value }),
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
