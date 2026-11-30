// The decision answer (plan 18 Step 2, #2256; reject, #2257): acts on the owner's latest classified
// reply on an open shape:decision issue. approve and option <X> close a decision on its outcome; reject
// closes it as not planned and sends its direct dependents to triage (answer-reject.ts). Every other
// reply is reported as not handled yet. decideAnswer is pure: it returns the action and its comment.
// applyAnswer performs that action through the injected runner. An answer already on the issue is
// never posted twice: a rerun only closes the issue, when it is still open and no owner reply is
// newer than the answer, and a reject's notices are added only where they are missing.
import type { IssueInput } from "../plan/index.js";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  applyReject,
  isRejectAnswer,
  rejectOf,
  type AnswerReject,
  type RejectRefusal,
} from "./answer-reject.js";
import type { DecisionBrief } from "./brief.js";

export { ANSWER_COMMAND } from "./answer-command.js";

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
  | AnswerReject
  | {
      readonly outcome: "not-handled";
      readonly issue: number;
      readonly message: string;
    }
  | { readonly outcome: "none"; readonly reason: string }
  | RejectRefusal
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

/** The line that opens an approve or option answer's comment, after its sender line. */
const ANSWERED_OPENER = "Answered: ";

/**
 * Whether a comment records this issue's own outcome: an approve or option answer, or a reject answer.
 * The same command also posts a reject's notice on each direct dependent, which names the rejected
 * decision instead; that notice is no answer, so a dependent is never closed by it.
 */
function isOutcomeOf(body: string): boolean {
  if (readSender(body)?.command !== ANSWER_COMMAND) {
    return false;
  }
  const newline = body.indexOf("\n");
  const text = newline === -1 ? "" : body.slice(newline + 1);
  return text.startsWith(ANSWERED_OPENER) || isRejectAnswer(body);
}

/**
 * The latest answer this command posted on the issue: its time, and whether it closed the decision as
 * not planned. Undefined when no answer is posted.
 */
function answeredOf(
  comments: readonly AnswerComment[],
): { readonly at: number; readonly rejected: boolean } | undefined {
  let latest: { readonly at: number; readonly rejected: boolean } | undefined;
  for (const comment of comments) {
    if (!isOutcomeOf(comment.body)) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (latest === undefined || at > latest.at) {
      latest = { at, rejected: isRejectAnswer(comment.body) };
    }
  }
  return latest;
}

/**
 * The action for an answer already on the issue, when no owner reply is newer than it: a reject
 * answer is re-read for its notices, and any other closes the issue with no new comment. Undefined
 * when the owner has replied since that answer, so the reply is read afresh.
 */
function postedActionOf(
  input: AnswerInput,
  brief: DecisionBrief,
  latest: { readonly at: number } | undefined,
): AnswerAction | undefined {
  const posted = answeredOf(input.comments);
  if (posted === undefined || (latest !== undefined && posted.at < latest.at)) {
    return undefined;
  }
  if (posted.rejected) {
    return rejectOf(input, brief, true);
  }
  return {
    outcome: "close",
    issue: input.issue,
    comment: undefined,
    ...countedOf(input),
  };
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
 * reject closes it as not planned, sending its direct dependents to triage, and any other reply is
 * not handled yet.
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
  const posted = postedActionOf(input, brief, latest);
  if (posted !== undefined) {
    return posted;
  }
  if (latest === undefined) {
    return none(`no owner reply on #${issue} yet, so nothing is answered`);
  }
  const reply = latest.reply;
  if (reply.kind === "reject") {
    return rejectOf(input, brief, false);
  }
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
  action: AnswerClose | AnswerReject,
): Promise<ApplyResult> {
  if (action.outcome === "reject") {
    return applyReject(runner, target, action);
  }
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
