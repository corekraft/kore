import {
  evidenceLinkOf,
  evidenceStatusOf,
  type EvidenceStatusRead,
} from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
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

async function statusOn(
  input: TwoWayDigestInput,
  pull: DigestPull,
): Promise<EvidenceStatusRead | undefined | string> {
  const done = await input.runner.run("gh", [
    "api",
    `repos/${input.repo}/commits/${pull.head}/status`,
  ]);
  const command = `harness decision two-way-digest --since ${input.since}`;
  if (done.code !== 0) {
    return `gh api could not read the kore/evidence status on ${short(pull.head)} for PR #${pull.number}: ${done.stderr.trim()}. Check gh auth status, then rerun ${command}.`;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(done.stdout);
  } catch {
    return `gh returned an unreadable kore/evidence status on ${short(pull.head)} for PR #${pull.number}. Rerun ${command}.`;
  }
  return evidenceStatusOf(raw);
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
  for (const pull of unasked) {
    const status = await statusOn(input, pull);
    if (typeof status === "string") {
      return status;
    }
    const evidence = evidenceLinkOf({
      repo: input.repo,
      number: pull.number,
      head: pull.head,
      body: pull.body,
      status,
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
