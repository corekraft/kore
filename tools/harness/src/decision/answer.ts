// The decision answer (plan 18 Step 2, #2256): acts on the owner's latest classified reply on an
// open shape:decision issue. Only approve and option <X> close a decision; every other reply is
// reported as not handled yet. decideAnswer is pure: it returns the close action and its comment.
// applyAnswer performs that action through the injected runner. An answer already on the issue is
// never posted twice: a rerun only closes the issue, when it is still open and no owner reply is
// newer than the answer.
import type { IssueInput } from "../plan/index.js";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender, signedBody } from "../sender/index.js";
import type { DecisionBrief } from "./brief.js";

/** The command a sender line names for an answer, and the one an answer already on the issue is found by. */
export const ANSWER_COMMAND = "decision answer";

/** One comment on the decision's issue: its body as GitHub holds it, and its time. */
export interface AnswerComment {
  readonly body: string;
  readonly at: string;
}

export interface AnswerInput {
  readonly issue: number;
  readonly state: "open" | "closed";
  /** The brief parsed from the issue body; undefined when the body is no brief. */
  readonly brief: DecisionBrief | undefined;
  /** The issue's comments: owner replies, the sessions' posts, and any answer already posted. */
  readonly comments: readonly AnswerComment[];
  /** The issues graph read, which the unblock counter walks to find each dependent and ready issue. */
  readonly graph: readonly IssueInput[];
  /** The spawn environment the sender line is read from. */
  readonly env: Readonly<Record<string, string | undefined>>;
}

/**
 * The close action: the issue closes, and its comment (sender line first) names the outcome, the
 * transitive dependents and the directly ready issues. `comment` is undefined when an answer is
 * already on the issue, so only the close is left to do.
 */
export interface AnswerClose {
  readonly outcome: "close";
  readonly issue: number;
  readonly comment: string | undefined;
  readonly dependents: readonly number[];
  readonly ready: readonly number[];
}

export type AnswerAction =
  | AnswerClose
  | {
      readonly outcome: "not-handled";
      readonly issue: number;
      readonly message: string;
    }
  | { readonly outcome: "none"; readonly reason: string }
  | { readonly outcome: "refused"; readonly reason: string };

/** The repository and directory every gh call runs against, on the decision's issue. */
export interface AnswerTarget {
  readonly repo: string;
  readonly cwd: string;
}

export type ApplyResult =
  | { readonly ok: true; readonly commentUrl: string | undefined }
  | { readonly ok: false; readonly error: string };

/** Each reply class that is not approve or an option, as the message names it. */
const REPLY_LABELS: Record<
  Exclude<DecisionReply["kind"], "approve" | "option">,
  string
> = {
  reject: "reject",
  hold: "hold",
  question: "question",
  "free-text": "free-text",
  "approve-all": "approve-all",
};

const none = (reason: string): AnswerAction => ({ outcome: "none", reason });
const refused = (reason: string): AnswerAction => ({
  outcome: "refused",
  reason,
});

/** The option letter: the text before the option's colon, or the whole option when it has none. */
function labelOf(option: string): string {
  const colon = option.indexOf(":");
  return (colon === -1 ? option : option.slice(0, colon)).trim();
}

/** The issue numbers in ascending order, written as #n. */
function refs(numbers: readonly number[]): string {
  return numbers.map((number) => `#${number}`).join(", ");
}

function unblockLine(dependents: readonly number[]): string {
  if (dependents.length === 0) {
    return "Unblocks no open issue.";
  }
  const noun = dependents.length === 1 ? "issue" : "issues";
  return `Unblocks ${dependents.length} open ${noun} transitively: ${refs(dependents)}.`;
}

function readyLine(ready: readonly number[]): string {
  return `Directly ready: ${ready.length === 0 ? "none" : refs(ready)}.`;
}

/** The owner's latest reply that reads as one, with its time. A comment a session wrote is never the owner's, so it is skipped unread. */
function latestReply(
  input: AnswerInput,
): { readonly reply: DecisionReply; readonly at: number } | undefined {
  let latest:
    { readonly reply: DecisionReply; readonly at: number } | undefined;
  for (const comment of input.comments) {
    if (readSender(comment.body) !== undefined) {
      continue;
    }
    const reply = classifyDecisionReply(comment.body, input.issue, comment.at);
    if (reply === undefined) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (latest === undefined || at >= latest.at) {
      latest = { reply, at };
    }
  }
  return latest;
}

/** The time of the latest answer this command posted on the issue, or undefined when none is posted. */
function answeredAt(comments: readonly AnswerComment[]): number | undefined {
  let latest: number | undefined;
  for (const comment of comments) {
    if (readSender(comment.body)?.command !== ANSWER_COMMAND) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (latest === undefined || at > latest) {
      latest = at;
    }
  }
  return latest;
}

/** The open issues that transitively wait on this one, and the direct ones that closing it makes ready, each in ascending order. */
function countedOf(input: AnswerInput): {
  readonly dependents: number[];
  readonly ready: number[];
} {
  const counted = unblockOf(input.issue, unblockInputOf(input.graph));
  return {
    dependents: [...counted.dependents].sort((a, b) => a - b),
    ready: [...counted.ready].sort((a, b) => a - b),
  };
}

/**
 * The close action for an approve or option reply: the outcome named in the comment, then the
 * unblock counter's dependents and directly ready issues. Refused when the environment cannot
 * sign the comment.
 */
function closeWith(input: AnswerInput, outcome: string): AnswerAction {
  const { dependents, ready } = countedOf(input);
  const body = [outcome, unblockLine(dependents), readyLine(ready)].join("\n");
  const signed = signedBody(input.env, ANSWER_COMMAND, body);
  if ("error" in signed) {
    return refused(signed.error);
  }
  return {
    outcome: "close",
    issue: input.issue,
    comment: signed.body,
    dependents,
    ready,
  };
}

/**
 * What to do with one open decision's reply (#2256). A closed issue, a body that is no brief, and
 * a decision with no owner reply yield nothing. An answer already on an open issue closes it with
 * no new comment, but only while no owner reply is newer than that answer: a reopened decision the
 * owner has replied to since is read afresh. Otherwise the owner's latest reply decides: approve
 * closes on the recommendation, option X on that option (refused when the brief does not name it),
 * and any other reply is not handled yet.
 */
export function decideAnswer(input: AnswerInput): AnswerAction {
  const { issue, brief } = input;
  if (input.state === "closed") {
    return none(`#${issue} is already closed, so there is no reply to act on`);
  }
  if (brief === undefined) {
    return none(`#${issue} carries no decision brief, so no reply closes it`);
  }
  const latest = latestReply(input);
  const postedAt = answeredAt(input.comments);
  if (
    postedAt !== undefined &&
    (latest === undefined || postedAt >= latest.at)
  ) {
    return {
      outcome: "close",
      issue,
      comment: undefined,
      ...countedOf(input),
    };
  }
  if (latest === undefined) {
    return none(`no owner reply on #${issue} yet, so nothing is answered`);
  }
  const reply = latest.reply;
  if (reply.kind === "approve") {
    return closeWith(
      input,
      `Answered: approve, so the decision closes on its recommendation, ${brief.recommendation}.`,
    );
  }
  if (reply.kind === "option") {
    const wanted = reply.option.toLowerCase();
    const found = brief.options.find(
      (option) => labelOf(option).toLowerCase() === wanted,
    );
    if (found === undefined) {
      const letters = brief.options.map(labelOf).join(", ");
      return refused(
        `The reply names option ${reply.option}, which is not one of #${issue}'s options (${letters}): reply with one of them.`,
      );
    }
    return closeWith(
      input,
      `Answered: option ${labelOf(found)}, so the decision closes on ${found}.`,
    );
  }
  return {
    outcome: "not-handled",
    issue,
    message: `Not handled yet: the owner's ${REPLY_LABELS[reply.kind]} reply on #${issue} closes nothing; only approve and option <X> close a decision.`,
  };
}

/**
 * Performs a close action through gh: the sender-lined comment first, then the close. A comment
 * that fails closes nothing. A close that fails after the comment names the rerun, which closes
 * the issue without posting anything new.
 */
export async function applyAnswer(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerClose,
): Promise<ApplyResult> {
  const number = String(action.issue);
  let commentUrl: string | undefined;
  if (action.comment !== undefined) {
    const posted = await runner.run(
      "gh",
      ["issue", "comment", number, "--repo", target.repo, "--body-file", "-"],
      { cwd: target.cwd, input: action.comment },
    );
    if (posted.code !== 0) {
      return {
        ok: false,
        error: `gh issue comment failed for #${number}: ${posted.stderr.trim()}. Check \`gh auth status\`, then rerun; nothing was closed.`,
      };
    }
    commentUrl = posted.stdout.trim();
  }
  const closed = await runner.run(
    "gh",
    ["issue", "close", number, "--repo", target.repo],
    { cwd: target.cwd },
  );
  if (closed.code !== 0) {
    const cause = closed.stderr.trim();
    return {
      ok: false,
      error:
        commentUrl === undefined
          ? `gh issue close failed for #${number}: ${cause}. Check \`gh auth status\`, then rerun.`
          : `The answer was posted on #${number}, but gh issue close failed: ${cause}. Rerun the answer: it closes the issue and posts nothing new.`,
    };
  }
  return { ok: true, commentUrl };
}
