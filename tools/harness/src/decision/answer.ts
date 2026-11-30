// The decision answer (plan 18 Step 2, #2256; reject, #2257; hold and question, #2258): acts on the owner's
// latest classified reply on an open shape:decision issue. approve and option <X> close a decision on its
// outcome; reject closes it as not planned and sends its direct dependents to triage (answer-reject.ts); hold
// makes it a one-way wait and a question pauses its default (answer-hold.ts). Every other reply is reported as
// not handled yet, unless it lifts a pause. decideAnswer is pure: it returns the action and its comment.
// applyAnswer, in answer-apply.ts, performs that action through the injected runner. An answer already on the
// issue is never posted twice: a rerun only closes the issue, when it is still open and no owner reply is
// newer than the answer, and a reject's notices are added only where they are missing.
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  holdOf,
  liftOf,
  questionOf,
  resumeOf,
  type AnswerLabels,
} from "./answer-hold.js";
import {
  isRejectAnswer,
  rejectOf,
  type AnswerReject,
  type RejectRefusal,
} from "./answer-reject.js";
import type { DecisionBrief } from "./brief.js";
import {
  labelOf,
  namedOptionOf,
  readingOf,
  type LatestReply,
} from "./answer-reading.js";

export { ANSWER_COMMAND } from "./answer-command.js";

/** One comment on the decision's issue: its body as GitHub holds it, and its time. */
export interface AnswerComment {
  readonly body: string;
  readonly at: string;
}

/** The issues graph the unblock counter reads, as the queue declares its input. */
type GraphIssues = Parameters<typeof unblockInputOf>[0];

export interface AnswerInput {
  readonly issue: number;
  readonly state: "open" | "closed";
  /** The brief parsed from the issue body; undefined when the body is no brief. */
  readonly brief: DecisionBrief | undefined;
  /** The issue's comments: owner replies, the sessions' posts, and any answer already posted. */
  readonly comments: readonly AnswerComment[];
  /**
   * Whether the decision routes two-way (#2259), as decisionRoute gives it with the two-way check flag. A two-way
   * decision closes on its reading at once; a one-way one waits for an untagged approve after the reading. Undefined
   * reads as one-way.
   */
  readonly twoWay?: boolean;
  /**
   * Whether the reading rules act (#2259): decision-two-way-check is on. Off, which is main's answer, a reading is
   * ignored: an approve closes on the recommendation and free text is not handled yet. Undefined reads as off.
   */
  readonly readingRules?: boolean;
  /** The issues graph read, which the unblock counter walks to find each dependent and ready issue. */
  readonly graph: GraphIssues;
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
  /** Set when the decision is paused: decision:paused is lifted before the close (#2258). */
  readonly resume?: true;
}

export type AnswerAction =
  | AnswerClose
  | AnswerReject
  | AnswerLabels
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
 * decision instead; that notice is no answer, so a dependent is never closed by it. A hold comment is no
 * answer either: it opens with its own line, so it matches neither test.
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
    ...resumeOf(input),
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
    ...resumeOf(input),
  };
}

/** A reply that is no approve, option or reject: a hold, a question, or any other reply, which lifts a pause or is not handled yet. */
type OtherReply = Exclude<
  DecisionReply,
  { readonly kind: "approve" | "option" | "reject" }
>;

/** The sentence a reply that closes nothing adds when it lifts a paused decision's pause. */
const PAUSE_LIFTED = "Its pause is lifted: decision:paused is removed.";

/** The action for a reply other than approve, option or reject (#2258): a hold, a question, or any other reply. */
function otherReplyOf(
  input: AnswerInput,
  brief: DecisionBrief,
  reply: OtherReply,
  latest: LatestReply,
): AnswerAction {
  if (reply.kind === "hold") {
    return holdOf(input, latest.at);
  }
  if (reply.kind === "free-text") {
    const action = readingActionOf(input, brief, latest, "free-text");
    if (action !== undefined) {
      if (action.outcome !== "none") {
        return action;
      }
      // A one-way reading waits (#2259): nothing closes, but the reply lifts a pause.
      const lift = liftOf(input, `${action.reason}. ${PAUSE_LIFTED}`);
      return lift === undefined ? action : { ...lift, note: action.reason };
    }
  }
  if (reply.kind === "question") {
    return questionOf(input);
  }
  const message = `Not handled yet: the owner's ${REPLY_LABELS[reply.kind]} reply on #${input.issue} closes nothing; only approve and option <X> close a decision.`;
  const lift = liftOf(input, `${message} ${PAUSE_LIFTED}`);
  return lift === undefined
    ? { outcome: "not-handled", issue: input.issue, message }
    : { ...lift, note: message };
}

/**
 * The action for a reading (#2259). A one-way decision's free-text reading does nothing until an untagged approve
 * follows it, and a two-way decision closes at once. An approve after a reading closes on the option the reading
 * names, not on the recommendation. A reading that names no option of the brief is refused, naming the options.
 */
function readingActionOf(
  input: AnswerInput,
  brief: DecisionBrief,
  latest: LatestReply,
  by: "free-text" | "approve",
): AnswerAction | undefined {
  const reading = readingOf(input.issue, input.comments, latest);
  if (input.readingRules !== true || reading === undefined) {
    return undefined;
  }
  if (by === "free-text" && input.twoWay !== true) {
    return none(
      `#${input.issue} is one-way, so its reading waits for an untagged approve that follows it`,
    );
  }
  const letters = brief.options.map(labelOf).join(", ");
  const named = namedOptionOf(reading.body);
  if (named === undefined) {
    return refused(
      `The reading on #${input.issue} names no option, so nothing closes on it: post a reading that says read as option <X> with one of the options (${letters}), then rerun.`,
    );
  }
  const found = brief.options.find(
    (option) => labelOf(option).toLowerCase() === named.toLowerCase(),
  );
  if (found === undefined) {
    return refused(
      `The reading on #${input.issue} reads option ${named}, which is not one of #${input.issue}'s options (${letters}): post a reading that reads one of them, then rerun.`,
    );
  }
  return closeWith(
    input,
    `Answered: the reading on #${input.issue} reads option ${labelOf(found)}, so the decision closes on ${found}.`,
  );
}

/**
 * What to do with one open decision's reply (#2256). A closed issue, a body that is no brief, and
 * a decision with no owner reply yield nothing. An answer already on an open issue closes it with
 * no new comment, but only while no owner reply is newer than that answer: a reopened decision the
 * owner has replied to since is read afresh. Otherwise the owner's latest reply decides: approve
 * closes on the recommendation, option X on that option (refused when the brief does not name it),
 * reject closes it as not planned, sending its direct dependents to triage, hold makes it a one-way
 * wait, and a question pauses its default. Any other reply is not handled yet, and lifts a pause.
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
    return (
      readingActionOf(input, brief, latest, "approve") ??
      closeWith(
        input,
        `Answered: approve, so the decision closes on its recommendation, ${brief.recommendation}.`,
      )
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
  return otherReplyOf(input, brief, reply, latest);
}
