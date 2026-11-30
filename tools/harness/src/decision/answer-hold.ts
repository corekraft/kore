// The hold and question branches of the decision answer (plan 18, #2258). A hold makes the decision a one-way
// wait: it gets decision:one-way-wait and a signed comment that says it will not take its default. A question
// pauses the default: it gets decision:paused, and the owner's next reply that is not a question lifts the pause.
// Every function here is pure: it returns the label action, which answer-hold-apply.ts performs through gh. A
// hold adds nothing a rerun already has, a recorded hold comment or a label already on the decision.
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  type DecisionLabel,
} from "./answer-labels.js";
import type { AnswerAction, AnswerComment, AnswerInput } from "./answer.js";

/** The line that opens a hold's comment, which a recorded hold is recognized by. */
const HOLD_OPENER =
  "Held: the decision is a one-way wait, so it will not take its default.";

/** The text a hold's comment says after its opener: the decision stays open until the owner decides it. */
const HOLD_BODY = `${HOLD_OPENER} It stays open, labelled ${ONE_WAY_WAIT_LABEL}, until the owner replies approve, option <X> or reject.`;

/**
 * The label action a hold or a question makes: the comment to post, sender line first, when there is one;
 * the labels to add and to remove; and the line the report prints for it.
 */
export interface AnswerLabels {
  readonly outcome: "labels";
  readonly issue: number;
  readonly comment: string | undefined;
  readonly add: readonly DecisionLabel[];
  readonly remove: readonly DecisionLabel[];
  readonly message: string;
  /**
   * The reply that did not close the decision, set only when a non-question reply lifts a pause: the
   * report of a dry run prints it beside the label change it would make.
   */
  readonly note?: string;
}

/** The labels the graph read gives the decision, which the answer reads before it acts. */
function labelsOf(input: AnswerInput): readonly string[] {
  return (
    input.graph.find((issue) => issue.number === input.issue)?.labels ?? []
  );
}

/** Whether the decision carries decision:paused, which a question set and the next non-question reply lifts. */
function pausedOf(input: AnswerInput): boolean {
  return labelsOf(input).includes(PAUSED_DECISION_LABEL);
}

/** A comment body without its first line, which is the sender line when the comment has one. */
function bodyOf(body: string): string {
  const newline = body.indexOf("\n");
  return newline === -1 ? "" : body.slice(newline + 1);
}

/** Whether a comment is the hold comment this command signed: its sender line, then the hold's opener. */
export function isHoldAnswer(body: string): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(HOLD_OPENER)
  );
}

/** The time of the latest hold comment this command posted on the issue, or undefined when none is posted. */
function recordedHoldOf(
  comments: readonly AnswerComment[],
): number | undefined {
  let latest: number | undefined;
  for (const comment of comments) {
    if (!isHoldAnswer(comment.body)) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (latest === undefined || at > latest) {
      latest = at;
    }
  }
  return latest;
}

/**
 * The line a hold reports: the label it adds, named when it adds one, and that its pause was lifted when a
 * question had paused it. A hold that adds no label says the decision is a one-way wait already.
 */
function holdMessage(issue: number, added: boolean, lifted: boolean): string {
  const base = added
    ? `#${issue} gets ${ONE_WAY_WAIT_LABEL}: it is a one-way wait and will not take its default, and it waits for the owner's reply.`
    : `#${issue} is a one-way wait: it will not take its default and waits for the owner's reply.`;
  return lifted
    ? `${base} Its pause is lifted: decision:paused is removed.`
    : base;
}

/**
 * The action for a hold reply, which the owner gave at `at`. A hold comment this command posted at or after
 * that reply is already recorded, so it is not posted again; a label already on the decision is not added
 * again. A paused decision's hold lifts the pause in the same action. Refused when the environment cannot
 * sign the comment, and nothing is labelled. Nothing at all to do is reported as none.
 */
export function holdOf(input: AnswerInput, at: number): AnswerAction {
  const recorded = recordedHoldOf(input.comments);
  const alreadyHeld = recorded !== undefined && recorded >= at;
  const add: DecisionLabel[] = labelsOf(input).includes(ONE_WAY_WAIT_LABEL)
    ? []
    : [ONE_WAY_WAIT_LABEL];
  const remove: DecisionLabel[] = pausedOf(input)
    ? [PAUSED_DECISION_LABEL]
    : [];
  let comment: string | undefined;
  if (!alreadyHeld) {
    const signed = signedBody(input.env, ANSWER_COMMAND, HOLD_BODY);
    if ("error" in signed) {
      return { outcome: "refused", reason: signed.error };
    }
    comment = signed.body;
  }
  if (comment === undefined && add.length === 0 && remove.length === 0) {
    return {
      outcome: "none",
      reason: `#${input.issue} is already a one-way wait, so nothing new is posted.`,
    };
  }
  return {
    outcome: "labels",
    issue: input.issue,
    comment,
    add,
    remove,
    message: holdMessage(input.issue, add.length > 0, remove.length > 0),
  };
}

/**
 * The action for a question: decision:paused is added, and no comment is posted. A decision already paused
 * by a question is left as it is, so a rerun adds nothing.
 */
export function questionOf(input: AnswerInput): AnswerAction {
  if (pausedOf(input)) {
    return {
      outcome: "none",
      reason: `#${input.issue} is already paused by a question, so nothing changes.`,
    };
  }
  return {
    outcome: "labels",
    issue: input.issue,
    comment: undefined,
    add: [PAUSED_DECISION_LABEL],
    remove: [],
    message: `#${input.issue} gets ${PAUSED_DECISION_LABEL}: its default waits until the owner's next reply that is not a question.`,
  };
}

/**
 * The lift a non-question reply makes on a paused decision: decision:paused is removed, and the message is
 * the one the reply's report carries. Undefined when the decision is not paused, so the reply is reported
 * as not handled, as before.
 */
export function liftOf(
  input: AnswerInput,
  message: string,
): AnswerLabels | undefined {
  if (!pausedOf(input)) {
    return undefined;
  }
  return {
    outcome: "labels",
    issue: input.issue,
    comment: undefined,
    add: [],
    remove: [PAUSED_DECISION_LABEL],
    message,
  };
}

/**
 * The resume flag a close or a reject carries when the decision is paused, so the pause is lifted before the
 * close. Spread into the action; an unpaused decision carries no flag at all.
 */
export function resumeOf(input: AnswerInput): { readonly resume?: true } {
  return pausedOf(input) ? { resume: true } : {};
}
