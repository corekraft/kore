import type { CommandContext } from "../runtime/index.js";
import { readSender, withoutSender } from "../sender/index.js";
import { authorOf, type MarkerAuthor } from "../marker-author/index.js";
import { JudgeError } from "./errors.js";
import { authoredOf } from "./pr-authors.js";
import { run } from "./pr-read.js";
import { sendBackHead, sendBackReason } from "./send-back.js";
import { carriedTrail, type Carry } from "./verdict-trail-carry.js";

export const JUDGE_APPROVE = "judge approve";

export interface Approval {
  readonly kind: "judge" | "owner";
  readonly login: string;
  readonly commit: string;
  readonly at: string;
  readonly carriedFrom?: string;
}

export interface SendBack {
  readonly head: string;
  readonly reason: string;
  readonly login: string;
  readonly at: string;
  readonly carriedFrom?: string;
}

export interface Trail {
  readonly approvals: readonly Approval[];
  readonly sendBacks: readonly SendBack[];
  readonly carries?: readonly Carry[];
}

export interface Rerun {
  readonly merge: string;
}

export type Gate =
  | { readonly ok: true; readonly approval: Approval }
  | { readonly ok: false; readonly reason: string };

type Row = Record<string, unknown>;

export const normalizeLogin = (login: string): string =>
  login.replace(/^app\//, "").replace(/\[bot\]$/, "");

const JUDGE_LOGIN = "kore-judge";

export const isJudgeAccount = (
  author: MarkerAuthor | null | undefined,
): boolean =>
  author?.type === "Bot" && normalizeLogin(author.login) === JUDGE_LOGIN;

const isOwnerAccount = (
  author: MarkerAuthor | null | undefined,
  owner: string,
): boolean =>
  author?.type === "User" && author.login !== "" && author.login === owner;

const trusted = (
  author: MarkerAuthor | null | undefined,
  owner: string,
): boolean => isJudgeAccount(author) || isOwnerAccount(author, owner);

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

function approvalsOf(review: Row, owner: string): Approval[] {
  const commit = isRow(review["commit"]) ? review["commit"]["oid"] : undefined;
  if (
    typeof commit !== "string" ||
    commit === "" ||
    !isTime(review["submittedAt"])
  ) {
    return [];
  }
  const at = review["submittedAt"];
  const author = authorOf(review["author"]);
  const login = normalizeLogin(author?.login ?? "");
  const body = typeof review["body"] === "string" ? review["body"] : "";
  const sender = readSender(body);
  if (sender?.command === JUDGE_APPROVE && trusted(author, owner)) {
    return [{ kind: "judge" as const, login, commit, at }];
  }
  if (isOwnerAccount(author, owner) && sender === undefined) {
    return [{ kind: "owner" as const, login, commit, at }];
  }
  return [];
}

function sendBacksOf(comment: Row, pr: number, owner: string): SendBack[] {
  if (typeof comment["body"] !== "string" || !isTime(comment["createdAt"])) {
    throw unreadable(pr);
  }
  const author = authorOf(comment["author"]);
  const stripped = withoutSender(comment["body"]);
  const reason = sendBackReason(stripped);
  const head = sendBackHead(stripped);
  if (reason === undefined || head === undefined || !trusted(author, owner)) {
    return [];
  }
  const login = normalizeLogin(author?.login ?? "");
  return [{ head, reason, login, at: comment["createdAt"] }];
}

export function trailFromRecord(
  value: unknown,
  pr: number,
  owner: string,
): Trail {
  const root = isRow(value) ? value : {};
  const reviews = rowsOf(root["reviews"], pr);
  const comments = rowsOf(root["comments"], pr);
  return {
    approvals: reviews
      .filter((review) => review["state"] === "APPROVED")
      .flatMap((review) => approvalsOf(review, owner)),
    sendBacks: comments.flatMap((comment) => sendBacksOf(comment, pr, owner)),
  };
}

export function readTrail(stdout: string, pr: number, owner: string): Trail {
  return trailFromRecord(recordOf(stdout, pr), pr, owner);
}

export interface TrailScope {
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly owner: string;
  readonly rerun: string;
}

export async function trailOf(
  context: CommandContext,
  scope: TrailScope,
): Promise<Trail> {
  const fix = `Check \`gh auth status\` and the PR number, then rerun \`${scope.rerun}\`.`;
  const out = await run(
    context,
    scope.root,
    [
      "pr",
      "view",
      String(scope.pr),
      "--json",
      "baseRefName,headRefOid",
      "--repo",
      scope.repo,
    ],
    scope.pr,
    fix,
  );
  const authored = await authoredOf(
    context,
    scope.root,
    scope.repo,
    scope.pr,
    fix,
  );
  return await carriedTrailOf(
    context,
    scope,
    { ...recordOf(out, scope.pr), ...authored },
    scope.pr,
    scope.owner,
  );
}

export async function carriedTrailOf(
  context: CommandContext,
  scope: Pick<TrailScope, "root" | "repo">,
  record: Row,
  pr: number,
  owner: string,
): Promise<Trail> {
  return await carriedTrail(
    context,
    scope,
    trailFromRecord(record, pr, owner),
    record,
  );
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
      approval.login === normalizeLogin(login) &&
      standsAfter(approval, sent),
  );
}

export function sendBackStanding(
  trail: Trail,
  head: string,
): SendBack | undefined {
  const sent = newest(sendBacksOn(trail, head));
  if (sent === undefined) {
    return undefined;
  }
  const overtaken = approvalsOn(trail, head).some(
    (approval) => time(approval.at) > time(sent.at),
  );
  return overtaken ? undefined : sent;
}

export function approvedHead(trail: Trail, head: string): boolean {
  return (
    sendBackStanding(trail, head) === undefined &&
    approvalsOn(trail, head).length > 0
  );
}

export function approvedAfter(
  trail: Trail,
  head: string,
  at: string | undefined,
): boolean {
  if (at === undefined) {
    return false;
  }
  return approvalsOn(trail, head).some(
    (approval) => time(approval.at) > time(at),
  );
}

export function approvalText(approval: Approval): string {
  return `the ${approval.kind} approval by ${approval.login} at ${approval.at}`;
}

export function gateFor(
  trail: Trail,
  head: string,
  pr: number,
  rerun: Rerun,
): Gate {
  const sent = sendBackStanding(trail, head);
  if (sent !== undefined) {
    const carried =
      sent.carriedFrom === undefined ? "" : `, carried to head ${short(head)}`;
    return {
      ok: false,
      reason: `PR #${pr} was not merged: the judge sent head ${short(sent.carriedFrom ?? head)} back on ${sent.at} with the reason "${oneLine(sent.reason)}"${carried}, and no approval of that head is newer than it. The judge must judge the head again, and approve it only if it passes; then rerun \`${rerun.merge}\`.`,
    };
  }
  const approval = newest(approvalsOn(trail, head));
  if (approval === undefined) {
    return {
      ok: false,
      reason: `PR #${pr} was not merged: head ${short(head)} has no judge approval and no owner approval. The judge must judge the head, and approve it only if it passes; then rerun \`${rerun.merge}\`.`,
    };
  }
  return { ok: true, approval };
}

export function approvalFor(
  trail: Trail,
  head: string,
  pr: number,
  rerun: Rerun,
): Approval {
  const gate = gateFor(trail, head, pr, rerun);
  if (!gate.ok) {
    throw new JudgeError(gate.reason);
  }
  return gate.approval;
}
