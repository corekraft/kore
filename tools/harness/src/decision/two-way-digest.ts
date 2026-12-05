import {
  evidenceLinkOf,
  evidenceStatusOf,
  type EvidenceStatusRead,
} from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
import { repositoryGraphql, type GraphqlRaw as Raw } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import type { DigestFall, DigestItem } from "./two-way-digest-render.js";

export interface DigestDefault {
  number: number;
  title: string;
  labels: readonly string[];
  defaultedAt: string;
  overturned: boolean;
}

export interface DigestReview {
  author: string;
  state: string;
  at: string;
}

export interface DigestComment {
  author: string;
  body: string;
  at: string;
}

export interface DigestPull {
  number: number;
  title: string;
  body: string;
  labels: readonly string[];
  head: string;
  mergedAt: string;
  reviews: readonly DigestReview[];
  comments: readonly DigestComment[];
}

export interface TwoWayDigestInput {
  since: string;
  owner: string;
  defaults: readonly DigestDefault[];
  pulls: readonly DigestPull[];
  reverted: ReadonlySet<number>;
  runner: Runner;
  repo: string;
}

const DEFAULT_PATTERN = "two-way";
const NO_PATTERN = "none declared";
const PRODUCT_PREFIX = "product-";

function productOf(labels: readonly string[]): string | undefined {
  const label = labels.find((each) => each.startsWith(PRODUCT_PREFIX));
  return label?.slice(PRODUCT_PREFIX.length);
}

const dayOf = (iso: string): string => iso.slice(0, 10);

export function ownerApproved(pull: DigestPull, owner: string): boolean {
  const me = owner.toLowerCase();
  const merged = Date.parse(pull.mergedAt);
  const reviewed = pull.reviews.some(
    (review) =>
      review.author.toLowerCase() === me &&
      review.state === "APPROVED" &&
      Date.parse(review.at) <= merged,
  );
  if (reviewed) {
    return true;
  }
  return pull.comments.some(
    (comment) =>
      comment.author.toLowerCase() === me &&
      readSender(comment.body) === undefined &&
      comment.body.trim().toLowerCase() === "approve" &&
      Date.parse(comment.at) <= merged,
  );
}

function patternOf(body: string): string {
  const declared = parseDeclaration(body);
  return declared.ok ? declared.pattern : NO_PATTERN;
}

const short = (sha: string): string => sha.slice(0, 12);

const STATUS_BATCH = 50;
const SHA = /^[0-9a-f]{40}$/;

const commandOf = (input: TwoWayDigestInput): string =>
  `harness decision two-way-digest --since ${input.since}`;

function statusSelection(batch: readonly DigestPull[]): string {
  return batch
    .map(
      (pull, k) =>
        `c${k}: object(oid: "${pull.head}") { ... on Commit { oid status { contexts { context state } } } }`,
    )
    .join("\n    ");
}

async function batchOf(
  input: TwoWayDigestInput,
  batch: readonly DigestPull[],
): Promise<Raw | string> {
  const invalid = batch.find((pull) => !SHA.test(pull.head));
  if (invalid !== undefined) {
    return `PR #${invalid.number}'s merged head ${short(invalid.head)} is not a 40-character commit id, so its kore/evidence status cannot be read. Check the head with gh pr view ${invalid.number} --json headRefOid, then rerun ${commandOf(input)}.`;
  }
  const [first] = batch;
  const read = await repositoryGraphql(
    input.runner,
    `the kore/evidence statuses starting at PR #${first?.number ?? 0}`,
    input.repo,
    statusSelection(batch),
  );
  return typeof read === "string" ? `${read} Rerun ${commandOf(input)}.` : read;
}

function oidOf(commit: unknown): unknown {
  return typeof commit === "object" && commit !== null && "oid" in commit
    ? commit.oid
    : undefined;
}

function statusOf(
  input: TwoWayDigestInput,
  pull: DigestPull,
  commit: unknown,
): EvidenceStatusRead | undefined | string {
  const at = `${short(pull.head)} for PR #${pull.number}`;
  if (commit === null) {
    return `the kore/evidence status on ${at} cannot be read: its commit is not in ${input.repo}. Rerun ${commandOf(input)}.`;
  }
  if (oidOf(commit) !== pull.head) {
    return `gh returned an unreadable kore/evidence status on ${at}. Rerun ${commandOf(input)}.`;
  }
  return evidenceStatusOf(commit);
}

async function statusesOf(
  input: TwoWayDigestInput,
  pulls: readonly DigestPull[],
): Promise<Map<number, EvidenceStatusRead | undefined> | string> {
  const statuses = new Map<number, EvidenceStatusRead | undefined>();
  for (let start = 0; start < pulls.length; start += STATUS_BATCH) {
    const batch = pulls.slice(start, start + STATUS_BATCH);
    const read = await batchOf(input, batch);
    if (typeof read === "string") {
      return read;
    }
    for (const [k, pull] of batch.entries()) {
      const status = statusOf(input, pull, read[`c${k}`]);
      if (typeof status === "string") {
        return status;
      }
      statuses.set(pull.number, status);
    }
  }
  return statuses;
}

export async function twoWayDigestItems(
  input: TwoWayDigestInput,
): Promise<DigestItem[] | string> {
  const start = Date.parse(`${input.since}T00:00:00Z`);
  const defaults: DigestItem[] = input.defaults
    .filter((decision) => Date.parse(decision.defaultedAt) >= start)
    .map((decision) => ({
      kind: "default",
      subject: `#${decision.number}`,
      title: decision.title,
      date: dayOf(decision.defaultedAt),
      pattern: DEFAULT_PATTERN,
      product: productOf(decision.labels),
      evidence: undefined,
      mark: decision.overturned ? "overturned" : "none",
    }));
  const merged: DigestItem[] = [];
  const unasked = input.pulls.filter(
    (pull) =>
      Date.parse(pull.mergedAt) >= start && !ownerApproved(pull, input.owner),
  );
  const statuses = await statusesOf(input, unasked);
  if (typeof statuses === "string") {
    return statuses;
  }
  for (const pull of unasked) {
    const evidence = evidenceLinkOf({
      repo: input.repo,
      number: pull.number,
      head: pull.head,
      body: pull.body,
      status: statuses.get(pull.number),
    });
    merged.push({
      kind: "unasked-merge",
      subject: `PR #${pull.number}`,
      title: pull.title,
      date: dayOf(pull.mergedAt),
      pattern: patternOf(pull.body),
      product: productOf(pull.labels),
      evidence: evidence.link,
      evidenceReason: evidence.reason,
      mark: input.reverted.has(pull.number) ? "reverted" : "none",
    });
  }
  return [...defaults, ...merged];
}

export interface DigestFallInput {
  capability: string;
  product: string;
  rung: string;
  at: string;
}

export function twoWayDigestFalls(input: {
  since: string;
  falls: readonly DigestFallInput[];
}): DigestFall[] {
  const start = Date.parse(`${input.since}T00:00:00Z`);
  return input.falls
    .filter((fall) => Date.parse(fall.at) >= start)
    .map((fall) => ({
      date: dayOf(fall.at),
      capability: fall.capability,
      product: fall.product,
      rung: fall.rung,
    }));
}
