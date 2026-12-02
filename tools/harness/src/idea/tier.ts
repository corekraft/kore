import { IdeaError } from "./error.js";

export const TIER_COST_METRIC = "metrics.tokensPerIdea";
export const TIER_GUARD_METRIC = "rework.sendBacksPerIdea";
export const TIER_FIELDS: readonly string[] = ["model", "effort"];

export interface Tier {
  fields: string[];
  guardMetric: string;
}

export function readTier(
  get: (key: string) => string,
): { tier: Tier } | undefined {
  const change = get("tier-change");
  if (change === "") {
    return undefined;
  }
  return {
    tier: {
      fields: change.split(",").map((field) => field.trim()),
      guardMetric: get("guard-metric"),
    },
  };
}

export function renderTier(tier: Tier | undefined): string[] {
  if (tier === undefined) {
    return [];
  }
  return [
    `tier-change: ${tier.fields.join(", ")}`,
    `guard-metric: ${tier.guardMetric}`,
  ];
}

export function tierFromFlags(flags: {
  tierChange?: string | undefined;
  guardMetric?: string | undefined;
}): Tier | undefined {
  const { tierChange, guardMetric } = flags;
  if (tierChange === undefined) {
    return undefined;
  }
  if (guardMetric === undefined) {
    throw new IdeaError(
      `A tier idea is missing --guard-metric; pass --guard-metric ${TIER_GUARD_METRIC}, because a tier change is measured on cost and judge send-backs together.`,
    );
  }
  const fields = tierChange.split(",").map((field) => field.trim());
  const stray = fields.find((field) => !TIER_FIELDS.includes(field));
  if (stray !== undefined) {
    throw new IdeaError(
      `--tier-change "${tierChange}" names ${stray}; a tier change edits only model or effort in an agent definition's frontmatter.`,
    );
  }
  if (guardMetric !== TIER_GUARD_METRIC) {
    throw new IdeaError(
      `--guard-metric "${guardMetric}" is not the judge send-backs metric; use ${TIER_GUARD_METRIC}.`,
    );
  }
  return { fields, guardMetric };
}

export function attachTier<H extends { metric: string; direction: string }>(
  harness: H | undefined,
  tier: Tier | undefined,
): H | (H & { tier: Tier }) | undefined {
  if (tier === undefined) {
    return harness;
  }
  if (harness === undefined) {
    throw new IdeaError(
      "--tier-change needs --kind harness; add it with the cost hypothesis.",
    );
  }
  if (harness.metric !== TIER_COST_METRIC) {
    throw new IdeaError(
      `A tier idea's hypothesis metric is ${TIER_COST_METRIC} (tokens per idea), not ${harness.metric}; pass --metric ${TIER_COST_METRIC} --direction down.`,
    );
  }
  if (harness.direction !== "down") {
    throw new IdeaError(
      `A tier idea expects ${TIER_COST_METRIC} to fall; pass --direction down.`,
    );
  }
  return { ...harness, tier };
}
