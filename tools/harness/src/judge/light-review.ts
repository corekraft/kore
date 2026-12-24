import type { AuthorTrust } from "../marker-author/index.js";
import { withoutSender } from "../sender/index.js";
import { currentOn, type Check, type Checks, type PrView } from "./checks.js";
import {
  carriedHeads,
  earlierHeadsOf,
  type CarryOption,
  type CarryScope,
} from "./checks-review.js";
import { TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";
import { trustedPrComments } from "./trusted-comments.js";

const CLEAN = /^no violations\.?$/i;
const FIX =
  "Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.";

function verdictOf(body: string): string {
  return (VERDICT_LINE.exec(body)?.[1] ?? "").replace(TRAILING_HEAD, "").trim();
}

export function lightReview(
  view: PrView,
  heads: readonly string[],
  trust: AuthorTrust | undefined,
): Check {
  const failed = trustedPrComments(view.comments, trust)
    .map((c) => ({ ...c, body: withoutSender(c.body) }))
    .filter((c) => VERDICT_LINE.test(c.body) && currentOn(view, c, heads))
    .map((c) => verdictOf(c.body))
    .find((verdict) => !CLEAN.test(verdict));
  return failed === undefined
    ? { result: "pass" }
    : { result: "fail", detail: `${failed}. ${FIX}` };
}

export function lightHeadsOf(
  scope: CarryScope,
  view: PrView,
  reviewers: readonly string[],
  carry: CarryOption | undefined,
  trust: AuthorTrust | undefined,
): Promise<string[]> {
  return carriedHeads(
    scope,
    view.headSha,
    earlierHeadsOf(view, reviewers, trust),
    carry,
  );
}

export function withLightReview(
  checks: Checks,
  view: PrView,
  light: boolean,
  heads: readonly string[],
  trust: AuthorTrust | undefined,
): Checks {
  return light
    ? { ...checks, principlesReview: lightReview(view, heads, trust) }
    : checks;
}
