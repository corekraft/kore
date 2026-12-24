import type { AuthorTrust } from "../marker-author/index.js";
import type { Runner } from "../runtime/index.js";
import { withoutSender } from "../sender/index.js";
import { isListedReviewer } from "./reviewers.js";
import { NAMED_HEAD, TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";
import { trustedPrComments } from "./trusted-comments.js";
import { verdictHeads } from "./verdict-carry.js";

export interface ReviewComment {
  body: string;
  author?: string | undefined;
  type?: string | undefined;
  createdAt: string;
}

export interface ReviewView {
  headSha: string;
  headCommittedAt: string | undefined;
  comments: readonly ReviewComment[];
  commitShas?: readonly string[];
}

export interface ReviewVerdict {
  result: "pass" | "fail" | "missing" | "unverified";
  detail?: string;
}

export interface CarryOption {
  readonly base: string;
  readonly carryOn: boolean;
  readonly warn?: ((line: string) => void) | undefined;
}

export function currentOn(
  view: ReviewView,
  comment: ReviewComment,
  heads: readonly string[],
): boolean {
  const named = NAMED_HEAD.exec(comment.body)?.[1]?.toLowerCase();
  if (named !== undefined) {
    return heads.some((head) => head.toLowerCase().startsWith(named));
  }
  return (
    view.headCommittedAt !== undefined &&
    Date.parse(comment.createdAt) > Date.parse(view.headCommittedAt)
  );
}

export function current(view: ReviewView, comment: ReviewComment): boolean {
  return currentOn(view, comment, [view.headSha]);
}

export function earlierHeadsOf(
  view: ReviewView,
  reviewers: readonly string[],
  trust: AuthorTrust | undefined,
): string[] {
  const named = trustedPrComments(view.comments, trust)
    .filter((comment) => isListedReviewer(comment, reviewers))
    .map((comment) => withoutSender(comment.body))
    .filter((body) => VERDICT_LINE.test(body))
    .map((body) => NAMED_HEAD.exec(body)?.[1]?.toLowerCase())
    .filter((name): name is string => name !== undefined);
  return (view.commitShas ?? []).filter(
    (sha) => sha !== view.headSha && named.some((name) => sha.startsWith(name)),
  );
}

export interface CarryScope {
  readonly runner: Runner;
  readonly root: string;
  readonly repo: string;
}

export async function carriedHeads(
  scope: CarryScope,
  head: string,
  earlier: readonly string[],
  carry: CarryOption | undefined,
): Promise<string[]> {
  if (carry === undefined || !carry.carryOn || earlier.length === 0) {
    return [head];
  }
  return verdictHeads(scope.runner, {
    root: scope.root,
    repo: scope.repo,
    base: carry.base,
    head,
    earlierHeads: earlier,
    carryOn: true,
    fetchFirst: true,
    ...(carry.warn === undefined ? {} : { warn: carry.warn }),
  });
}

export function reviewCheck(
  view: ReviewView,
  reviewers: readonly string[],
  heads: readonly string[] = [view.headSha],
  trust: AuthorTrust | undefined,
): ReviewVerdict {
  const reviews = trustedPrComments(view.comments, trust)
    .map((c) => ({ ...c, body: withoutSender(c.body) }))
    .filter((c) => VERDICT_LINE.test(c.body));
  if (reviews.length === 0) {
    return {
      result: "missing",
      detail:
        "no `principles-review:` comment; run the principles-review agent and post its verdict as `principles-review: No violations.` or `principles-review: <n> violations`",
    };
  }
  const trusted = reviews
    .filter((c) => isListedReviewer(c, reviewers) && currentOn(view, c, heads))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .at(-1);
  if (trusted === undefined) {
    return {
      result: "unverified",
      detail: `no principles-review comment from ${reviewers.join(" or ")} for the current head (name it as "head <sha>", or post it after the head commit); rerun the review on the current head`,
    };
  }
  const verdict = (VERDICT_LINE.exec(trusted.body)?.[1] ?? "")
    .replace(TRAILING_HEAD, "")
    .trim();
  return /^no violations\.?$/i.test(verdict)
    ? { result: "pass" }
    : { result: "fail", detail: verdict };
}

export async function principlesCheck(
  scope: CarryScope,
  view: ReviewView,
  reviewers: readonly string[],
  carry: CarryOption | undefined,
  trust: AuthorTrust | undefined,
): Promise<ReviewVerdict> {
  const heads = await carriedHeads(
    scope,
    view.headSha,
    earlierHeadsOf(view, reviewers, trust),
    carry,
  );
  return reviewCheck(view, reviewers, heads, trust);
}
