// A guard metric on any harness idea (#2406): a flow report metric that must not worsen, watched
// beside the hypothesis metric and printed beside it in the outcome summary. A tier idea keeps its
// own guard in its tier block (tier.ts), so these leave one with a tier change alone.
import { IdeaError } from "./error.js";

/** The guard of a harness file as `{ guardMetric }` to spread into its hypothesis; undefined when it declares none or has a tier change. */
export function readGuard(
  get: (key: string) => string,
): { guardMetric: string } | undefined {
  const guardMetric = get("guard-metric");
  if (get("tier-change") !== "" || guardMetric === "") {
    return undefined;
  }
  return { guardMetric };
}

/** The frontmatter line of a guard metric; none without one, or for a tier idea, whose tier block writes it. */
export function renderGuard(harness: {
  guardMetric?: string;
  tier?: unknown;
}): string[] {
  if (harness.tier !== undefined || harness.guardMetric === undefined) {
    return [];
  }
  return [`guard-metric: ${harness.guardMetric}`];
}

/**
 * The hypothesis with the guard metric attached. Untouched without one, or with a tier change,
 * whose tier block takes it; an IdeaError when the idea is not a harness idea, or the guard is not
 * a flow report metric or is the hypothesis metric itself. `metrics` are the flow report's.
 */
export function attachGuard<H extends { metric: string }>(
  harness: H | undefined,
  flags: {
    guardMetric?: string | undefined;
    tierChange?: string | undefined;
    metrics: readonly string[];
  },
): H | (H & { guardMetric: string }) | undefined {
  const { guardMetric, tierChange, metrics } = flags;
  if (guardMetric === undefined || tierChange !== undefined) {
    return harness;
  }
  if (harness === undefined) {
    throw new IdeaError(
      "--guard-metric needs --kind harness; add it with the hypothesis, or leave the guard flag out.",
    );
  }
  if (!metrics.includes(guardMetric)) {
    throw new IdeaError(
      `--guard-metric "${guardMetric}" is not a flow report metric; use one of ${metrics.join(", ")} (see \`harness flow report --json\`).`,
    );
  }
  if (guardMetric === harness.metric) {
    throw new IdeaError(
      `--guard-metric names the hypothesis metric ${guardMetric}; a guard watches another metric, so name a different one.`,
    );
  }
  return { ...harness, guardMetric };
}
