// The brief issue's read for `decision ask` (ADR 0120): the body and the comment bodies, read through gh, which
// the outside-product check counts. A failed call or a reply that cannot be read is refused; nothing is posted.
import { DecisionError, type IssueRead } from "../decision/index.js";
import type { Runner } from "../runtime/index.js";

/**
 * The body and comment bodies of a brief issue, read through `gh issue view`: the brief and the verdicts the
 * outside-product check counts. A failed call is refused with the fix; nothing is posted.
 */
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

/**
 * The body and comment bodies of a `gh issue view --json body,comments` reply, in order. A reply with no
 * body, or with no comment list, is refused: without them the brief and its verdicts cannot be read.
 */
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
  return { body: reply.body, comments: comments.map(commentBodyOf) };
}

/** The body of a comment as gh printed it; a comment with no text body reads as empty, so it counts as no verdict. */
function commentBodyOf(comment: unknown): string {
  return typeof comment === "object" &&
    comment !== null &&
    "body" in comment &&
    typeof comment.body === "string"
    ? comment.body
    : "";
}
