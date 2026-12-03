import type { ReReviewRate } from "../flow/index.js";

function line(kind: string, { reviews, withFindings, rate }: ReReviewRate) {
  const title = `Re-review finding rate, ${kind} reviews`;
  return rate === null
    ? `${title}: no re-review with a verdict in this range`
    : `${title}: ${withFindings} of ${reviews} re-reviews found violations, ${Math.round(rate * 100)}%`;
}

export function reReviewLines({
  delta,
  full,
}: {
  delta: ReReviewRate;
  full: ReReviewRate;
}): string[] {
  return [line("delta", delta), line("full", full)];
}
