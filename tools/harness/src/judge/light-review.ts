import { withoutSender } from "../sender/index.js";
import { current, type Check, type Checks, type PrView } from "./checks.js";
import { TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";

const CLEAN = /^no violations\.?$/i;
const FIX =
  "Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.";

function verdictOf(body: string): string {
  return (VERDICT_LINE.exec(body)?.[1] ?? "").replace(TRAILING_HEAD, "").trim();
}

export function lightReview(view: PrView): Check {
  const failed = view.comments
    .map((c) => ({ ...c, body: withoutSender(c.body) }))
    .filter((c) => VERDICT_LINE.test(c.body) && current(view, c))
    .map((c) => verdictOf(c.body))
    .find((verdict) => !CLEAN.test(verdict));
  return failed === undefined
    ? { result: "pass" }
    : { result: "fail", detail: `${failed}. ${FIX}` };
}

export function withLightReview(
  checks: Checks,
  view: PrView,
  light: boolean,
): Checks {
  return light ? { ...checks, principlesReview: lightReview(view) } : checks;
}
