// The items of the two-way digest (plan 18, ADR 0191; #2261): every two-way decision that defaulted and
// every pull request merged without an owner approval, from one window. Pure: the defaults, the pull
// requests and the reverts come in; nothing is read from the ledger, GitHub or the clock.
import { parseDeclaration } from "../judge/index.js";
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

/** A merged pull request: its title and body, its labels, its reviews and comments, and when it merged. */
export interface DigestPull {
  number: number;
  title: string;
  body: string;
  labels: readonly string[];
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

/**
 * The digest items of one window: each default from `since` on, marked when overturned; then each pull
 * request merged from `since` on that the owner did not approve, marked when a later revert reverted it.
 */
export function twoWayDigestItems(input: TwoWayDigestInput): DigestItem[] {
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
  const merged: DigestItem[] = input.pulls
    .filter(
      (pull) =>
        Date.parse(pull.mergedAt) >= start && !ownerApproved(pull, input.owner),
    )
    .map((pull) => ({
      kind: "unasked-merge",
      subject: `PR #${pull.number}`,
      title: pull.title,
      date: dayOf(pull.mergedAt),
      pattern: patternOf(pull.body),
      product: productOf(pull.labels),
      evidence: undefined,
      mark: input.reverted.has(pull.number) ? "reverted" : "none",
    }));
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
