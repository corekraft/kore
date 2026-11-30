// The reject branch of the decision answer (plan 18, #2257). A reject closes the decision as not planned.
// Its comment names the open issues that transitively wait on it as affected, not unblocked, and the
// ones that wait on it directly as sent to triage. Each direct dependent then gets one notice naming
// the rejected decision, the needs-triage label, and no ready-for-agent label, so the researcher re-plans
// it and no writer builds on the rejected decision. rejectOf is pure; applyReject reads each direct
// dependent first and posts or labels only what is not already there, so a rerun adds nothing that is
// on the issue.
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { liftPause } from "./answer-hold-apply.js";
import { resumeOf } from "./answer-hold.js";
import type { AnswerInput, AnswerTarget, ApplyResult } from "./answer.js";
import type { DecisionBrief } from "./brief.js";

/** The label that sends a rejected decision's direct dependent back to triage. */
export const TRIAGE_LABEL = "needs-triage";

/** The label that marks an issue ready for a writer; a rejected decision's direct dependent loses it. */
export const READY_LABEL = "ready-for-agent";

/** The line that opens a reject answer's comment, which an answer already on the issue is recognized by. */
const REJECT_OPENER = "Rejected: the decision closes as not planned.";

/** The reject the decision makes: its comment, the dependents it names, and the notice each direct one gets. */
export interface AnswerReject {
  readonly outcome: "reject";
  readonly issue: number;
  /** The decision's comment, sender line first; undefined when a reject answer is already on the issue. */
  readonly comment: string | undefined;
  /** The open issues that transitively wait on the decision: affected, not unblocked, each listed only. */
  readonly dependents: readonly number[];
  /** The open issues that wait on the decision directly: each gets the notice and the triage label. */
  readonly direct: readonly number[];
  /** The notice each direct dependent gets, sender line first; the same text for every one. */
  readonly notice: string;
  /** Set when the decision is paused: decision:paused is lifted before the close (#2258). */
  readonly resume?: true;
}

export interface RejectRefusal {
  readonly outcome: "refused";
  readonly reason: string;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

/** A comment body without its first line, which is the sender line when the comment has one. */
function bodyOf(body: string): string {
  const newline = body.indexOf("\n");
  return newline === -1 ? "" : body.slice(newline + 1);
}

/** Whether a comment is a reject answer this command posted: its sender line, then the reject's opening line. */
export function isRejectAnswer(body: string): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(REJECT_OPENER)
  );
}

/** The notice's text for one rejected decision: it names the decision by number and the dependent's new state. */
function noticeText(issue: number, question: string): string {
  return `Rejected: #${issue} (${question}) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;
}

/** Whether a comment is the notice this command posted for one rejected decision. */
function isNoticeOf(body: string, issue: number): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(`Rejected: #${issue} (`)
  );
}

/** The issue numbers in ascending order, written as #n, joined by commas. */
function refs(numbers: readonly number[]): string {
  return numbers.map((number) => `#${number}`).join(", ");
}

function affectedLine(dependents: readonly number[]): string {
  if (dependents.length === 0) {
    return "Affected, not unblocked: none.";
  }
  const noun = dependents.length === 1 ? "issue" : "issues";
  return `Affected, not unblocked: ${dependents.length} open ${noun} transitively: ${refs(dependents)}.`;
}

function triageLine(direct: readonly number[]): string {
  return `Sent to triage: ${direct.length === 0 ? "none" : refs(direct)}.`;
}

/** The open issues that wait on the decision directly, in ascending order. A hot-file link is no dependency. */
function directOf(
  issue: number,
  counted: ReturnType<typeof unblockInputOf>,
): number[] {
  const direct = new Set<number>();
  for (const edge of counted.edges) {
    if (
      !edge.hotFile &&
      edge.blocker === issue &&
      edge.blocked !== issue &&
      counted.open.has(edge.blocked)
    ) {
      direct.add(edge.blocked);
    }
  }
  return [...direct].sort((a, b) => a - b);
}

/**
 * The reject for an open decision with a brief. The decision's comment is signed only when no reject
 * answer is on the issue yet; the notice is always signed, since a direct dependent may still lack it.
 * Refused, with the reason, when the environment cannot name the sender.
 */
export function rejectOf(
  input: AnswerInput,
  brief: DecisionBrief,
  posted: boolean,
): AnswerReject | RejectRefusal {
  const counted = unblockInputOf(input.graph);
  const dependents = [...unblockOf(input.issue, counted).dependents].sort(
    (a, b) => a - b,
  );
  const direct = directOf(input.issue, counted);
  let comment: string | undefined;
  if (!posted) {
    const signed = signedBody(
      input.env,
      ANSWER_COMMAND,
      [REJECT_OPENER, affectedLine(dependents), triageLine(direct)].join("\n"),
    );
    if ("error" in signed) {
      return { outcome: "refused", reason: signed.error };
    }
    comment = signed.body;
  }
  const notice = signedBody(
    input.env,
    ANSWER_COMMAND,
    noticeText(input.issue, brief.question),
  );
  if ("error" in notice) {
    return { outcome: "refused", reason: notice.error };
  }
  return {
    outcome: "reject",
    issue: input.issue,
    comment,
    dependents,
    direct,
    notice: notice.body,
    ...resumeOf(input),
  };
}

/** What a direct dependent's gh read holds: its comments' bodies and its label names. */
interface Dependent {
  readonly comments: readonly string[];
  readonly labels: readonly string[];
}

/** The named string field of each item in a gh list, in order. */
function fieldsOf(list: unknown, field: string): string[] {
  if (!Array.isArray(list)) {
    return [];
  }
  return list.flatMap((item: unknown) => {
    if (!isObj(item)) {
      return [];
    }
    const value = item[field];
    return typeof value === "string" ? [value] : [];
  });
}

/** A direct dependent as gh reads it, or undefined when gh printed no JSON object. */
function dependentOf(stdout: string): Dependent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!isObj(parsed)) {
    return undefined;
  }
  return {
    comments: fieldsOf(parsed["comments"], "body"),
    labels: fieldsOf(parsed["labels"], "name"),
  };
}

/**
 * The failure of one direct dependent's step, or undefined when its notice is on it and its labels are
 * right: needs-triage added, ready-for-agent removed. The labels go in one edit, which runs before the close.
 */
async function noticeDependent(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerReject,
  dependent: number,
): Promise<string | undefined> {
  const number = String(dependent);
  const rerun =
    "Nothing is closed; rerun the answer, which posts nothing twice.";
  const read = await runner.run(
    "gh",
    [
      "issue",
      "view",
      number,
      "--repo",
      target.repo,
      "--json",
      "comments,labels",
    ],
    { cwd: target.cwd },
  );
  if (read.code !== 0) {
    return `gh issue view failed for #${number}: ${read.stderr.trim()}. ${rerun}`;
  }
  const state = dependentOf(read.stdout);
  if (state === undefined) {
    return `gh issue view printed no JSON for #${number}. ${rerun}`;
  }
  if (!state.comments.some((body) => isNoticeOf(body, action.issue))) {
    const posted = await runner.run(
      "gh",
      ["issue", "comment", number, "--repo", target.repo, "--body-file", "-"],
      { cwd: target.cwd, input: action.notice },
    );
    if (posted.code !== 0) {
      return `gh issue comment failed for #${number}: ${posted.stderr.trim()}. ${rerun}`;
    }
  }
  const labels: string[] = [];
  if (!state.labels.includes(TRIAGE_LABEL)) {
    labels.push("--add-label", TRIAGE_LABEL);
  }
  if (state.labels.includes(READY_LABEL)) {
    labels.push("--remove-label", READY_LABEL);
  }
  if (labels.length > 0) {
    const labelled = await runner.run(
      "gh",
      ["issue", "edit", number, "--repo", target.repo, ...labels],
      { cwd: target.cwd },
    );
    if (labelled.code !== 0) {
      return `gh issue edit failed for #${number}: ${labelled.stderr.trim()}. ${rerun}`;
    }
  }
  return undefined;
}

/**
 * Performs a reject through gh: the decision's comment (when none is on the issue yet), then each
 * direct dependent's notice and label edit where missing, then the close as not planned. The first failed
 * step stops the run and closes nothing; a rerun finds every step already done and only does the rest.
 */
export async function applyReject(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerReject,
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
  for (const dependent of action.direct) {
    const failure = await noticeDependent(runner, target, action, dependent);
    if (failure !== undefined) {
      return { ok: false, error: failure };
    }
  }
  if (action.resume === true) {
    const lifted = await liftPause(runner, target, action.issue);
    if (lifted !== undefined) {
      return { ok: false, error: lifted };
    }
  }
  const closed = await runner.run(
    "gh",
    [
      "issue",
      "close",
      number,
      "--repo",
      target.repo,
      "--reason",
      "not planned",
    ],
    { cwd: target.cwd },
  );
  if (closed.code !== 0) {
    return {
      ok: false,
      error: `gh issue close failed for #${number}: ${closed.stderr.trim()}. Rerun the answer: it closes the issue and posts nothing new.`,
    };
  }
  return { ok: true, commentUrl };
}
