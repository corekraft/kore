import type { Runner } from "../runtime/index.js";
import {
  type Comment,
  type IssueView,
  issueLink,
  gh,
  type Pull,
  readIssue,
  readMergedPull,
  readReopenTimes,
  retryText,
  type Target,
} from "./done-github.js";
import { readHandoff } from "./handoff.js";

const PROOF_LOGINS = ["kore-writer"];
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;
const SENDER_PREFIX = "sender: ";
const FINISH_LINE = "Finished by its agent with kore relay done.";
const PULL_PREFIX = "Merged pull request ";
const HEAD_PREFIX = "Head commit: ";
const PULL_NUMBER = /\/pull\/(\d+)$/;

export interface FinishSliceInput {
  readonly slice: number;
  readonly repoRoot: string;
}

export type FinishSliceResult =
  | { readonly finished: true; readonly pr: number; readonly head: string }
  | {
      readonly finished: false;
      readonly missing: readonly string[];
      readonly reason: string;
    };

interface Draft {
  readonly pull: Pull;
  readonly proof: Comment;
  readonly handoff: string;
}

function subjectOf(slice: number, title: string): string {
  return `"${title}" (${issueLink(slice)})`;
}

function trusted(comment: Comment): boolean {
  return (
    TRUSTED.includes(comment.authorAssociation ?? "") ||
    PROOF_LOGINS.includes(comment.author?.login ?? "")
  );
}

function firstLine(comment: Comment): string {
  const lines = (comment.body ?? "").split(/\r?\n/).map((line) => line.trim());
  return (lines[0]?.startsWith(SENDER_PREFIX) ? lines[1] : lines[0]) ?? "";
}

function findProof(pull: Pull): Comment | undefined {
  return pull.comments.find(
    (comment) =>
      trusted(comment) &&
      PROOF_LINE.exec(firstLine(comment))?.[1] === pull.headRefOid,
  );
}

function isFinish(comment: Comment): boolean {
  return trusted(comment) && firstLine(comment).startsWith(FINISH_LINE);
}

function lineStarting(comment: Comment, prefix: string): string | undefined {
  return (comment.body ?? "")
    .split(/\r?\n/)
    .find((line) => line.startsWith(prefix));
}

function storedResult(comment: Comment): FinishSliceResult | undefined {
  const head = lineStarting(comment, HEAD_PREFIX)?.slice(HEAD_PREFIX.length);
  const pullLine = lineStarting(comment, PULL_PREFIX);
  const url = pullLine?.slice(pullLine.lastIndexOf(" ") + 1);
  const pr = Number(url?.match(PULL_NUMBER)?.[1]);
  if (!head || !Number.isInteger(pr) || pr < 1) {
    return undefined;
  }
  return { finished: true, pr, head: head.trim() };
}

function closedResult(
  slice: number,
  issue: IssueView,
  finish: Comment | undefined,
): FinishSliceResult {
  const completed =
    issue.state === "CLOSED" && issue.stateReason === "COMPLETED";
  const stored = completed && finish ? storedResult(finish) : undefined;
  if (stored) {
    return stored;
  }
  throw new Error(
    `"${issue.title}" (${issueLink(slice)}) is ${issue.state.toLowerCase()}, not open. Nothing was posted or closed. Check it with gh issue view ${slice}.`,
  );
}

async function reopenedAfter(
  target: Target,
  finish: Comment,
): Promise<boolean> {
  const finishedAt = Date.parse(finish.createdAt ?? "");
  return (await readReopenTimes(target)).some((at) => at > finishedAt);
}

function reopenedError(slice: number, issue: IssueView): Error {
  return new Error(
    `"${issue.title}" (${issueLink(slice)}) was reopened after its finish. Nothing was posted or closed. Check it with gh issue view ${slice} --comments, then finish the new work in a new slice.`,
  );
}

function missingParts(
  slice: number,
  issue: IssueView,
  pull: Pull | undefined,
  proof: Comment | undefined,
  handoff: string | undefined,
): { missing: string[]; reasons: string[] } {
  const missing: string[] = [];
  const reasons: string[] = [];
  if (!pull) {
    missing.push("merge", "proof");
    reasons.push(
      `No merged pull request into main has the line Refs #${slice}. Wait until the judge merges it, then run kore relay done --slice ${slice} again.`,
    );
  } else if (!proof) {
    missing.push("proof");
    reasons.push(
      `Pull request "${pull.title}" (${pull.url}) is merged at head ${pull.headRefOid}, with no runtime proof of that head. Post a comment whose first line is Runtime proof of head ${pull.headRefOid}, then run kore relay done --slice ${slice} again.`,
    );
  }
  if (handoff === undefined) {
    missing.push("handoff");
    reasons.push(
      `No handoff is kept for "${issue.title}" (${issueLink(slice)}). Keep the handoff of this turn, 1,000 characters at most, then run kore relay done --slice ${slice} again.`,
    );
  }
  return { missing, reasons };
}

async function postFinish(target: Target, draft: Draft): Promise<void> {
  const { pull, proof, handoff } = draft;
  const body = [
    `${FINISH_LINE} The merge, the runtime proof and the handoff were checked.`,
    "",
    `${PULL_PREFIX}"${pull.title}": ${pull.url}`,
    `Runtime proof: ${proof.url ?? pull.url}`,
    `${HEAD_PREFIX}${pull.headRefOid}`,
    "",
    "Handoff:",
    handoff,
  ].join("\n");
  await gh(
    target,
    ["issue", "comment", String(target.slice), "--body", body],
    retryText(target.slice),
  );
}

async function closeIssue(target: Target): Promise<void> {
  await gh(
    target,
    ["issue", "close", String(target.slice), "--reason", "completed"],
    `The finish comment is on the issue and the issue is still open. Run kore relay done --slice ${target.slice} again: it closes the issue and posts no second comment.`,
  );
}

export async function finishSlice(
  input: FinishSliceInput,
  runner: Runner,
): Promise<FinishSliceResult> {
  const { slice, repoRoot } = input;
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is the whole number of its issue, not ${slice}. Pass the number in the issue's link.`,
    );
  }
  const base: Target = {
    runner,
    repoRoot,
    slice,
    subject: issueLink(slice),
  };
  const issue = await readIssue(base);
  const target: Target = { ...base, subject: subjectOf(slice, issue.title) };
  const finish = issue.comments.find(isFinish);
  if (issue.state !== "OPEN") {
    return closedResult(slice, issue, finish);
  }
  if (
    finish &&
    issue.stateReason === "REOPENED" &&
    (await reopenedAfter(target, finish))
  ) {
    throw reopenedError(slice, issue);
  }
  const pull = await readMergedPull(target);
  const proof = pull && findProof(pull);
  const handoff = await readHandoff(repoRoot, slice, issue.title);
  if (!pull || !proof || handoff === undefined) {
    const { missing, reasons } = missingParts(
      slice,
      issue,
      pull,
      proof,
      handoff,
    );
    return { finished: false, missing, reason: reasons.join(" ") };
  }
  if (!finish) {
    await postFinish(target, { pull, proof, handoff });
  }
  await closeIssue(target);
  return { finished: true, pr: pull.number, head: pull.headRefOid };
}
