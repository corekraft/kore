import type { CommandContext } from "../runtime/index.js";
import { readSender, withoutSender } from "../sender/index.js";
import { JudgeError } from "./errors.js";
import { gh } from "./pr-read.js";
import { sendBackHead, sendBackReason } from "./send-back.js";

export const JUDGE_APPROVE = "judge approve";

export interface Approval {
  readonly kind: "judge" | "owner";
  readonly login: string;
  readonly commit: string;
  readonly at: string;
}

export interface SendBack {
  readonly head: string;
  readonly reason: string;
  readonly login: string;
  readonly at: string;
}

export interface Trail {
  readonly approvals: readonly Approval[];
  readonly sendBacks: readonly SendBack[];
}

export interface Rerun {
  readonly approve: string;
  readonly merge: string;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTime = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const time = (at: string): number => Date.parse(at);

const short = (head: string): string => head.slice(0, 7);

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

function unreadable(pr: number): JudgeError {
  return new JudgeError(
    `gh returned unreadable reviews or comments for PR #${pr}, so the judge's approvals and send-backs cannot be read. Check \`gh auth status\` and the PR number, then rerun the command.`,
  );
}

function recordOf(stdout: string, pr: number): Row {
  try {
    const value: unknown = JSON.parse(stdout);
    if (isRow(value)) {
      return value;
    }
  } catch {
    throw unreadable(pr);
  }
  throw unreadable(pr);
}

function rowsOf(value: unknown, pr: number): Row[] {
  if (!Array.isArray(value) || !value.every(isRow)) {
    throw unreadable(pr);
  }
  return value;
}

function loginOf(author: unknown): string {
  return isRow(author) && typeof author["login"] === "string"
    ? author["login"]
    : "";
}

function approvalsOf(
  review: Row,
  pr: number,
  owner: string | undefined,
): Approval[] {
  const commit = isRow(review["commit"]) ? review["commit"]["oid"] : undefined;
  if (
    typeof commit !== "string" ||
    commit === "" ||
    !isTime(review["submittedAt"])
  ) {
    throw unreadable(pr);
  }
  const at = review["submittedAt"];
  const login = loginOf(review["author"]);
  const body = typeof review["body"] === "string" ? review["body"] : "";
  const sender = readSender(body);
  if (sender?.command === JUDGE_APPROVE) {
    return [{ kind: "judge" as const, login, commit, at }];
  }
  if (owner !== undefined && login === owner && sender === undefined) {
    return [{ kind: "owner" as const, login, commit, at }];
  }
  return [];
}

function sendBacksOf(comment: Row, pr: number): SendBack[] {
  if (typeof comment["body"] !== "string" || !isTime(comment["createdAt"])) {
    throw unreadable(pr);
  }
  const stripped = withoutSender(comment["body"]);
  const reason = sendBackReason(stripped);
  const head = sendBackHead(stripped);
  if (reason === undefined || head === undefined) {
    return [];
  }
  return [
    {
      head,
      reason,
      login: loginOf(comment["author"]),
      at: comment["createdAt"],
    },
  ];
}

export function readTrail(stdout: string, pr: number, owner?: string): Trail {
  const root = recordOf(stdout, pr);
  const reviews = rowsOf(root["reviews"], pr);
  const comments = rowsOf(root["comments"], pr);
  return {
    approvals: reviews
      .filter((review) => review["state"] === "APPROVED")
      .flatMap((review) => approvalsOf(review, pr, owner)),
    sendBacks: comments.flatMap((comment) => sendBacksOf(comment, pr)),
  };
}

export async function trailOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  owner?: string,
): Promise<Trail> {
  const out = await gh(
    context,
    root,
    repo,
    ["pr", "view", String(pr), "--json", "reviews,comments"],
    pr,
  );
  return readTrail(out, pr, owner);
}

export function approvalsOn(trail: Trail, head: string): Approval[] {
  return trail.approvals.filter((approval) => approval.commit === head);
}

export function sendBacksOn(trail: Trail, head: string): SendBack[] {
  return trail.sendBacks.filter((sent) => sent.head === head);
}

function newest<T extends { readonly at: string }>(
  items: readonly T[],
): T | undefined {
  return items.reduce<T | undefined>(
    (best, item) =>
      best === undefined || time(item.at) >= time(best.at) ? item : best,
    undefined,
  );
}

function standsAfter(approval: Approval, sent: readonly SendBack[]): boolean {
  const last = newest(sent);
  return last === undefined || time(approval.at) > time(last.at);
}

export function hasJudgeApproval(
  trail: Trail,
  head: string,
  login: string,
): boolean {
  const sent = sendBacksOn(trail, head);
  return approvalsOn(trail, head).some(
    (approval) =>
      approval.kind === "judge" &&
      approval.login === login &&
      standsAfter(approval, sent),
  );
}

export function judgeApprovedAfter(
  trail: Trail,
  head: string,
  at: string | undefined,
): boolean {
  if (at === undefined) {
    return false;
  }
  return approvalsOn(trail, head).some(
    (approval) => approval.kind === "judge" && time(approval.at) > time(at),
  );
}

export function approvalText(approval: Approval): string {
  return `the ${approval.kind} approval by ${approval.login} at ${approval.at}`;
}

export function approvalFor(
  trail: Trail,
  head: string,
  pr: number,
  rerun: Rerun,
): Approval {
  const sent = newest(sendBacksOn(trail, head));
  const approval = newest(approvalsOn(trail, head));
  if (
    sent !== undefined &&
    (approval === undefined || !standsAfter(approval, [sent]))
  ) {
    throw new JudgeError(
      `PR #${pr} was not merged: the judge sent head ${short(head)} back on ${sent.at} with the reason "${oneLine(sent.reason)}", and no approval of that head is newer than it. Next step: rerun \`${rerun.approve}\` once the precheck passes, to approve this head again, or have the writer push a new head for the judge to verify.`,
    );
  }
  if (approval === undefined) {
    throw new JudgeError(
      `PR #${pr} was not merged: head ${short(head)} has no judge approval and no owner approval. Next step: run \`${rerun.approve}\` once the precheck passes, or have the owner approve that head on GitHub; then rerun \`${rerun.merge}\`.`,
    );
  }
  return approval;
}
