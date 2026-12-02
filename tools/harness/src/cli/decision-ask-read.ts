import {
  DecisionError,
  type BriefComment,
  type IssueRead,
} from "../decision/index.js";
import type { Runner } from "../runtime/index.js";

export async function readIssue(
  runner: Runner,
  root: string,
  target: { readonly number: string; readonly repo: string },
): Promise<IssueRead> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      target.number,
      "--repo",
      target.repo,
      "--json",
      "body,comments",
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new DecisionError(
      `gh issue view failed for issue #${target.number}: ${done.stderr.trim()}. Check \`gh auth status\` and that the issue exists.`,
    );
  }
  return issueReadOf(done.stdout, target.number);
}

function issueReadOf(stdout: string, number: string): IssueRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const reply: object =
    typeof parsed === "object" && parsed !== null ? parsed : {};
  if (!("body" in reply) || typeof reply.body !== "string") {
    throw new DecisionError(
      `gh issue view printed no body for issue #${number}, so whether it is a brief cannot be read. Check the issue on GitHub.`,
    );
  }
  if (!("comments" in reply) || !Array.isArray(reply.comments)) {
    throw new DecisionError(
      `gh issue view printed no comment list for issue #${number}, so its verdicts cannot be read. Check the issue on GitHub.`,
    );
  }
  const comments: unknown[] = reply.comments;
  return {
    body: reply.body,
    comments: comments.map((comment) => commentOf(comment, number)),
  };
}

function commentOf(comment: unknown, number: string): BriefComment {
  const url = urlOf(comment);
  if (url === undefined) {
    throw new DecisionError(
      `gh issue view printed a comment with no URL for issue #${number}, so a verdict on it cannot be linked. Rerun the command; if it persists, check the issue's comments with \`gh issue view ${number} --json comments\`.`,
    );
  }
  return { body: commentBodyOf(comment), url };
}

function urlOf(comment: unknown): string | undefined {
  return typeof comment === "object" &&
    comment !== null &&
    "url" in comment &&
    typeof comment.url === "string"
    ? comment.url
    : undefined;
}

function commentBodyOf(comment: unknown): string {
  return typeof comment === "object" &&
    comment !== null &&
    "body" in comment &&
    typeof comment.body === "string"
    ? comment.body
    : "";
}
