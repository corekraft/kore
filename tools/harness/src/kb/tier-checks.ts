// A model-tier idea's frontmatter (#218): cost and judge send-backs are declared together. Any
// other harness idea may declare a guard metric too (#2406).
// Docs: infra/plans/12-self-improving-loop.md

import {
  TIER_COST_METRIC,
  TIER_FIELDS,
  TIER_GUARD_METRIC,
} from "../idea/index.js";
import { finding, type Finding } from "./markdown.js";

type Keys = Map<string, { value: string; line: number }>;

type Entry = { value: string; line: number };

/** The guard metric of a tier idea: present, the judge send-backs metric, and still in the flow report. */
function guardProblem(
  guard: Entry | undefined,
  metrics: readonly string[],
): { message: string; fix: string } | undefined {
  if (guard === undefined) {
    return {
      message:
        "frontmatter guard-metric is missing for a tier idea; a tier change is measured on cost and judge send-backs together",
      fix: `add guard-metric: ${TIER_GUARD_METRIC}`,
    };
  }
  if (guard.value !== TIER_GUARD_METRIC) {
    return {
      message: `frontmatter guard-metric is ${guard.value}, not the judge send-backs metric`,
      fix: `use ${TIER_GUARD_METRIC}`,
    };
  }
  return metrics.includes(guard.value)
    ? undefined
    : {
        message: `frontmatter guard-metric ${guard.value} is not a flow report metric`,
        fix: `use one of ${metrics.join(", ")} (see \`harness flow report --json\`)`,
      };
}

/**
 * The guard metric of a harness idea with no tier change (#2406): any harness idea may watch
 * another flow report metric beside its hypothesis, printed in its outcome summary.
 */
function looseGuard(
  keys: Keys,
  metrics: readonly string[],
): { message: string; fix: string } | undefined {
  const guard = keys.get("guard-metric")?.value ?? "";
  if (keys.get("kind")?.value !== "harness") {
    return {
      message: "frontmatter guard-metric needs kind: harness",
      fix: "add kind: harness with the hypothesis fields, or remove the line",
    };
  }
  if (!metrics.includes(guard)) {
    return {
      message: `frontmatter guard-metric ${guard} is not a flow report metric`,
      fix: `use one of ${metrics.join(", ")} (see \`harness flow report --json\`)`,
    };
  }
  return guard === keys.get("hypothesis-metric")?.value
    ? {
        message: `frontmatter guard-metric is the hypothesis metric ${guard}`,
        fix: "name another flow report metric, or remove the line",
      }
    : undefined;
}

/** The finding for a guard metric on an idea with no tier change, if it has one. */
function looseGuardProblems(
  file: string,
  keys: Keys,
  metrics: readonly string[],
): Finding[] {
  const guard = keys.get("guard-metric");
  const problem = guard === undefined ? undefined : looseGuard(keys, metrics);
  return guard === undefined || problem === undefined
    ? []
    : [finding(file, guard.line, problem.message, problem.fix)];
}

/** Problems of a tier idea: one that declares only cost, names a field beyond model or effort, or guards on the wrong metric; and of any other idea's guard metric. */
export function tierProblems(
  file: string,
  keys: Keys,
  metrics: readonly string[],
): Finding[] {
  const change = keys.get("tier-change");
  const guard = keys.get("guard-metric");
  const at = (key: string) => keys.get(key)?.line ?? change?.line ?? 1;
  const problems: Finding[] = [];
  const bad = (key: string, message: string, fix: string) =>
    problems.push(finding(file, at(key), message, fix));
  if (change === undefined) {
    return looseGuardProblems(file, keys, metrics);
  }
  if (keys.get("kind")?.value !== "harness") {
    bad(
      "tier-change",
      "frontmatter tier-change needs kind: harness",
      "add kind: harness with the hypothesis fields, or remove the line",
    );
  }
  const stray = change.value
    .split(",")
    .map((field) => field.trim())
    .find((field) => !TIER_FIELDS.includes(field));
  if (stray !== undefined) {
    bad(
      "tier-change",
      `frontmatter tier-change names ${stray}; a tier change edits only model or effort in an agent definition's frontmatter`,
      "use model, effort or model, effort",
    );
  }
  const cost = keys.get("hypothesis-metric");
  if (cost !== undefined && cost.value !== TIER_COST_METRIC) {
    bad(
      "hypothesis-metric",
      `frontmatter hypothesis-metric is ${cost.value} on a tier idea; its cost metric is ${TIER_COST_METRIC}`,
      `use ${TIER_COST_METRIC}`,
    );
  }
  const direction = keys.get("hypothesis-direction");
  if (direction !== undefined && direction.value !== "down") {
    bad(
      "hypothesis-direction",
      `frontmatter hypothesis-direction is ${direction.value} on a tier idea, which saves cost`,
      "use down",
    );
  }
  const missing = guardProblem(guard, metrics);
  if (missing !== undefined) {
    bad("guard-metric", missing.message, missing.fix);
  }
  return problems;
}
