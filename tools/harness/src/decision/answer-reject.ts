import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { liftPause } from "./answer-hold-apply.js";
import { resumeOf } from "./answer-hold.js";
import type { AnswerInput, AnswerTarget, ApplyResult } from "./answer.js";
import type { DecisionBrief } from "./brief.js";

export const TRIAGE_LABEL = "needs-triage";

export const READY_LABEL = "ready-for-agent";

const REJECT_OPENER = "Rejected: the decision closes as not planned.";

export interface AnswerReject {
  readonly outcome: "reject";
  readonly issue: number;
  readonly comment: string | undefined;
  readonly dependents: readonly number[];
  readonly direct: readonly number[];
  readonly notice: string;
  readonly resume?: true;
}

export interface RejectRefusal {
  readonly outcome: "refused";
  readonly reason: string;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

function bodyOf(body: string): string {
  const newline = body.indexOf("\n");
  return newline === -1 ? "" : body.slice(newline + 1);
}

export function isRejectAnswer(body: string): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(REJECT_OPENER)
  );
}

function noticeText(issue: number, question: string): string {
  return `Rejected: #${issue} (${question}) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;
}

function isNoticeOf(body: string, issue: number): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith(`Rejected: #${issue} (`)
  );
}

export function isRejectNotice(body: string): boolean {
  return (
    readSender(body)?.command === ANSWER_COMMAND &&
    bodyOf(body).startsWith("Rejected: #")
  );
}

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

interface Dependent {
  readonly comments: readonly string[];
  readonly labels: readonly string[];
}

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

async function stateOf(
  runner: Runner,
  target: AnswerTarget,
  dependent: number,
): Promise<{ readonly value: Dependent } | { readonly error: string }> {
  const number = String(dependent);
  const read = await runner.run(
    "gh",
    [
      "issue",
      "view",
      number,
      "--repo",
      target.repo,
      "--json",
      target.trustedBodies === undefined ? "comments,labels" : "labels",
    ],
    { cwd: target.cwd },
  );
  if (read.code !== 0) {
    return {
      error: `gh issue view failed for #${number}: ${read.stderr.trim()}.`,
    };
  }
  const state = dependentOf(read.stdout);
  if (state === undefined) {
    return { error: `gh issue view printed no JSON for #${number}.` };
  }
  if (target.trustedBodies === undefined) {
    return { value: state };
  }
  const trusted = await target.trustedBodies(dependent);
  return "error" in trusted
    ? trusted
    : { value: { comments: trusted.value, labels: state.labels } };
}

async function noticeDependent(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerReject,
  dependent: number,
): Promise<string | undefined> {
  const number = String(dependent);
  const rerun =
    "Nothing is closed; rerun the answer, which posts nothing twice.";
  const read = await stateOf(runner, target, dependent);
  if ("error" in read) {
    return `${read.error} ${rerun}`;
  }
  const state = read.value;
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
