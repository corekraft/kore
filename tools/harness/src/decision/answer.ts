import type { DecisionReply } from "../ledger/index.js";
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
  optionNameOf,
  latestReply,
  optionNamed,
  readingOf,
  recordAgreesWith,
  REPLY_LABELS,
  spawnOf,
  type AnswerSpawn,
  type LatestReply,
} from "./answer-reading.js";

export { ANSWER_COMMAND } from "./answer-command.js";

export interface AnswerComment {
  readonly body: string;
  readonly at: string;
  readonly login: string;
}

type GraphIssues = Parameters<typeof unblockInputOf>[0];

export interface AnswerInput {
  readonly issue: number;
  readonly state: "open" | "closed";
  readonly brief: DecisionBrief | undefined;
  readonly owner: string;
  readonly comments: readonly AnswerComment[];
  readonly twoWay?: boolean;
  readonly readingRules?: boolean;
  readonly graph: GraphIssues;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export interface AnswerClose {
  readonly outcome: "close";
  readonly issue: number;
  readonly comment: string | undefined;
  readonly dependents: readonly number[];
  readonly ready: readonly number[];
  readonly resume?: true;
}

export type AnswerAction =
  | AnswerClose
  | AnswerReject
  | AnswerLabels
  | AnswerSpawn
  | {
      readonly outcome: "not-handled";
      readonly issue: number;
      readonly message: string;
    }
  | { readonly outcome: "none"; readonly reason: string }
  | RejectRefusal
  | { readonly outcome: "refused"; readonly reason: string };

export type TrustedBodies =
  { readonly value: readonly string[] } | { readonly error: string };

export interface AnswerTarget {
  readonly repo: string;
  readonly cwd: string;
  readonly rerun?: string;
  readonly trustedBodies?: (issue: number) => Promise<TrustedBodies>;
}

export type ApplyResult =
  | { readonly ok: true; readonly commentUrl: string | undefined }
  | { readonly ok: false; readonly error: string };

const none = (reason: string): AnswerAction => ({ outcome: "none", reason });
const refused = (reason: string): AnswerAction => ({
  outcome: "refused",
  reason,
});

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

const ANSWERED_OPENER = "Answered: ";

function isOutcomeOf(body: string): boolean {
  if (readSender(body)?.command !== ANSWER_COMMAND) {
    return false;
  }
  const newline = body.indexOf("\n");
  const text = newline === -1 ? "" : body.slice(newline + 1);
  return text.startsWith(ANSWERED_OPENER) || isRejectAnswer(body);
}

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

function unmatchedOf(issue: number): AnswerAction {
  return refused(
    `The answer recorded on #${issue} matches no owner reply on #${issue}, so nothing is closed and no older reply is acted on: rerun \`harness decision approve-all\` to close a decision it recorded, or post an owner reply on #${issue} to answer it afresh.`,
  );
}

function postedActionOf(
  input: AnswerInput,
  brief: DecisionBrief,
  latest: LatestReply | undefined,
): AnswerAction | undefined {
  const posted = answeredOf(input.comments);
  if (posted === undefined || (latest !== undefined && posted.at < latest.at)) {
    return undefined;
  }
  if (latest === undefined || !recordAgreesWith(input, posted, latest)) {
    return unmatchedOf(input.issue);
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

type OtherReply = Exclude<
  DecisionReply,
  { readonly kind: "approve" | "option" | "reject" }
>;

const PAUSE_LIFTED = "Its pause is lifted: decision:paused is removed.";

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

function readingActionOf(
  input: AnswerInput,
  brief: DecisionBrief,
  latest: LatestReply,
  by: "free-text" | "approve",
): AnswerAction | undefined {
  if (input.readingRules !== true) {
    return undefined;
  }
  const reading = readingOf(input.issue, input.comments, latest, input.owner);
  if (reading === undefined) {
    return by === "free-text"
      ? { ...spawnOf(input, latest.at, brief), ...resumeOf(input) }
      : undefined;
  }
  if (by === "free-text" && input.twoWay !== true) {
    return none(
      `#${input.issue} is one-way, so its reading waits for an untagged approve that follows it`,
    );
  }
  const letters = brief.options.map((o) => optionNameOf(o, labelOf)).join(", ");
  const named = namedOptionOf(reading.body);
  if (named === undefined) {
    return refused(
      `The reading on #${input.issue} names no option, so nothing closes on it: post a reading that says read as option <X> with one of the options (${letters}), then rerun.`,
    );
  }
  const found = optionNamed(brief.options, named, labelOf);
  if (found === undefined) {
    return refused(
      `The reading on #${input.issue} reads option ${named}, which is not one of #${input.issue}'s options (${letters}): post a reading that reads one of them, then rerun.`,
    );
  }
  return closeWith(
    input,
    `Answered: the reading on #${input.issue} reads option ${optionNameOf(found, labelOf)}, so the decision closes on ${found}.`,
  );
}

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
    const found = optionNamed(brief.options, reply.option, labelOf);
    if (found === undefined) {
      const letters = brief.options
        .map((o) => optionNameOf(o, labelOf))
        .join(", ");
      return refused(
        `The reply names option ${reply.option}, which is not one of #${issue}'s options (${letters}): reply with one of them.`,
      );
    }
    const ceiling =
      reply.ceiling === undefined ? "" : `, ceiling ${reply.ceiling}`;
    return closeWith(
      input,
      `Answered: option ${optionNameOf(found, labelOf)}${ceiling}, so the decision closes on ${found}.`,
    );
  }
  return otherReplyOf(input, brief, reply, latest);
}
