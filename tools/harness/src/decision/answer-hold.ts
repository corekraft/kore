import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  type DecisionLabel,
} from "./answer-labels.js";
import type { AnswerAction, AnswerComment, AnswerInput } from "./answer.js";

const HOLD_OPENER =
  "Held: the decision is a one-way wait, so it will not take its default.";

const HOLD_BODY = `${HOLD_OPENER} It stays open, labelled ${ONE_WAY_WAIT_LABEL}, until the owner replies approve, option <X> or reject.`;

export interface AnswerLabels {
  readonly outcome: "labels";
  readonly issue: number;
  readonly comment: string | undefined;
  readonly add: readonly DecisionLabel[];
  readonly remove: readonly DecisionLabel[];
  readonly message: string;
  readonly note?: string;
}

function labelsOf(input: AnswerInput): readonly string[] {
  return (
    input.graph.find((issue) => issue.number === input.issue)?.labels ?? []
  );
}

function pausedOf(input: AnswerInput): boolean {
  return labelsOf(input).includes(PAUSED_DECISION_LABEL);
}

function bodyOf(body: string): string {
  const newline = body.indexOf("\n");
  return newline === -1 ? "" : body.slice(newline + 1);
}

export function isHoldAnswer(body: string): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(HOLD_OPENER)
  );
}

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

function holdMessage(issue: number, added: boolean, lifted: boolean): string {
  const base = added
    ? `#${issue} gets ${ONE_WAY_WAIT_LABEL}: it is a one-way wait and will not take its default, and it waits for the owner's reply.`
    : `#${issue} is a one-way wait: it will not take its default and waits for the owner's reply.`;
  return lifted
    ? `${base} Its pause is lifted: decision:paused is removed.`
    : base;
}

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

export function resumeOf(input: AnswerInput): { readonly resume?: true } {
  return pausedOf(input) ? { resume: true } : {};
}
