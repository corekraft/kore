import type { MarkerAuthor } from "../marker-author/index.js";
import type { CommandContext } from "../runtime/index.js";
import type { PrComment } from "./checks.js";
import { JudgeError } from "./errors.js";
import { parsePrComments } from "./pr-comments.js";
import { run } from "./pr-read.js";

type Row = Record<string, unknown>;

export type CommentRecord = {
  readonly body: string;
  readonly createdAt: string;
  readonly author: MarkerAuthor;
};

export interface Authored {
  readonly reviews: Row[];
  readonly comments: CommentRecord[];
}

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function accountOf(user: unknown): Row | null {
  if (!isRow(user)) {
    return null;
  }
  return { login: textOf(user["login"]), type: textOf(user["type"]) };
}

function reviewOf(review: Row): Row {
  return {
    state: textOf(review["state"]),
    body: textOf(review["body"]),
    submittedAt: textOf(review["submitted_at"]),
    commit: { oid: textOf(review["commit_id"]) },
    author: accountOf(review["user"]),
  };
}

export function reviewRecordsOf(stdout: string): Row[] | undefined {
  let pages: unknown;
  try {
    pages = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
    return undefined;
  }
  const rows: unknown[] = pages.flat();
  return rows.every(isRow) ? rows.map(reviewOf) : undefined;
}

function commentRecord(comment: PrComment): CommentRecord {
  return {
    body: comment.body,
    createdAt: comment.createdAt,
    author: { login: comment.author ?? "", type: comment.type ?? "" },
  };
}

export function commentRecordsOf(stdout: string): CommentRecord[] | undefined {
  return parsePrComments(stdout)?.map(commentRecord);
}

export async function authoredOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  fix: string,
): Promise<Authored> {
  const reviewsOut = await run(
    context,
    root,
    ["api", `repos/${repo}/pulls/${pr}/reviews`, "--paginate", "--slurp"],
    pr,
    fix,
  );
  const commentsOut = await run(
    context,
    root,
    ["api", `repos/${repo}/issues/${pr}/comments`, "--paginate", "--slurp"],
    pr,
    fix,
  );
  const reviews = reviewRecordsOf(reviewsOut);
  const comments = parsePrComments(commentsOut);
  if (reviews === undefined || comments === undefined) {
    throw new JudgeError(
      `gh returned unreadable reviews or comments for PR #${pr}. ${fix}`,
    );
  }
  return { reviews, comments: comments.map(commentRecord) };
}
