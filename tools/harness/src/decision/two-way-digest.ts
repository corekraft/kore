// The items of the two-way digest (plan 18, ADR 0191; #2261; #2473): every two-way decision that defaulted
// and every pull request merged without an owner approval, from one window. The gatherer reads one
// kore/evidence status per such merge through the runner, and the rest comes in: the defaults, the pull
// requests and the reverts. Nothing is read from the ledger or the clock, and nothing is written.
import {
  evidenceLinkOf,
  evidenceStatusOf,
  type EvidenceStatusRead,
} from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import type { DigestFall, DigestItem } from "./two-way-digest-render.js";

/** A defaulted decision: the issue, its labels, when its default took effect, and whether an owner action overturned it. */
export interface DigestDefault {
  number: number;
  title: string;
  labels: readonly string[];
  /** When the default took effect, as an ISO time. */
  defaultedAt: string;
  /** True when an owner reopened or edited the decision after it defaulted. */
  overturned: boolean;
}

/** A review on a pull request: its author's login, its state, and when it was submitted. */
export interface DigestReview {
  author: string;
  state: string;
  /** When the review was submitted, as an ISO time. */
  at: string;
}

/** A comment on a pull request: its author's login, its body, and when it was written. */
export interface DigestComment {
  author: string;
  body: string;
  /** When the comment was written, as an ISO time. */
  at: string;
}

/** A merged pull request: its title and body, its labels, its head commit, its reviews and comments, and when it merged. */
export interface DigestPull {
  number: number;
  title: string;
  body: string;
  labels: readonly string[];
  /** The head commit the pull request merged with; its kore/evidence status is the change's evidence. */
  head: string;
  /** When the pull request merged, as an ISO time. */
  mergedAt: string;
  reviews: readonly DigestReview[];
  comments: readonly DigestComment[];
}

export interface TwoWayDigestInput {
  /** The first day of the window, YYYY-MM-DD; the window starts at 00:00 UTC of that day. */
  since: string;
  /** The owner's login: the only approver the digest recognises. */
  owner: string;
  defaults: readonly DigestDefault[];
  pulls: readonly DigestPull[];
  /** The numbers of the merged pull requests a later commit on main reverted. */
  reverted: ReadonlySet<number>;
  /** The runner the kore/evidence status of each unasked merge is read through: one read-only gh api call each. */
  runner: Runner;
  /** The `owner/name` every gh call names. */
  repo: string;
}

/** The pattern a defaulted decision is shown under: decisions declare none, and a default only takes a two-way door. */
const DEFAULT_PATTERN = "two-way";
/** The pattern a pull request is shown under when its body declares none. */
const NO_PATTERN = "none declared";
const PRODUCT_PREFIX = "product-";

/** The product a set of labels names: the first `product-<name>` label, or undefined when none. */
function productOf(labels: readonly string[]): string | undefined {
  const label = labels.find((each) => each.startsWith(PRODUCT_PREFIX));
  return label?.slice(PRODUCT_PREFIX.length);
}

/** The day of an ISO time, as YYYY-MM-DD in UTC. */
const dayOf = (iso: string): string => iso.slice(0, 10);

/**
 * Whether the owner approved a pull request before it merged: an APPROVED review by the owner's login,
 * or a bare `approve` comment by it. A comment that carries a sender line is an agent's relay, never the
 * owner's, and a longer comment that mentions approve is not an approval (AGENTS.md; the owner's rule).
 */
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

/** The pattern a pull request declares in its body, or none declared when the body declares none. */
function patternOf(body: string): string {
  const declared = parseDeclaration(body);
  return declared.ok ? declared.pattern : NO_PATTERN;
}

/** The first 12 characters of a commit, as the messages name a commit. */
const short = (sha: string): string => sha.slice(0, 12);

/**
 * The kore/evidence status on a merged head, read through gh api: the parsed status, undefined when the
 * head has none, or the message that says what failed and what to run next. One read-only call.
 */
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

/**
 * The digest items of one window: each default from `since` on, marked when overturned; then each pull
 * request merged from `since` on that the owner did not approve, marked when a later revert reverted it
 * and carrying the link to its evidence. A refused status read returns its message, and no item.
 */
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

/** A rung a capability lost, as the flow ladder reports it: the capability, its first listed product, the rung lost, and when. */
export interface DigestFallInput {
  capability: string;
  product: string;
  rung: string;
  /** When the rung was lost, as an ISO time. */
  at: string;
}

/**
 * The falls of one window: each fall lost from `since` on, dated by its day, in the order the ladder gave them. A fall before the window's first day is not in it; no fall is subtracted from any count.
 */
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
