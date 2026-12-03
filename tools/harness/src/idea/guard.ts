import { IdeaError } from "./error.js";

export function readGuard(
  get: (key: string) => string,
): { guardMetric: string } | undefined {
  const guardMetric = get("guard-metric");
  if (get("tier-change") !== "" || guardMetric === "") {
    return undefined;
  }
  return { guardMetric };
}

export function renderGuard(harness: {
  guardMetric?: string;
  tier?: unknown;
}): string[] {
  if (harness.tier !== undefined || harness.guardMetric === undefined) {
    return [];
  }
  return [`guard-metric: ${harness.guardMetric}`];
}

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
