import { RulesetError } from "./declared.js";
import { PAGE, type GitHubRulesets } from "./github.js";

type Json = Record<string, unknown>;

export const PERIODS = ["hour", "day", "week", "month"];

export interface Subject {
  repo: string;
  target: string;
  ruleset: string;
  targetId: number | undefined;
  timePeriod: string;
}

export interface Insights {
  repo: string;
  target: string;
  ruleset: string;
  timePeriod: string;
  suites: number;
  firings: number;
  byRule: Record<string, number>;
  actors: string[];
  truncated: boolean;
}

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function firedRules(detail: Json, ruleset: string, id: number | undefined) {
  const evaluations = Array.isArray(detail["rule_evaluations"])
    ? (detail["rule_evaluations"] as unknown[])
    : [];
  return evaluations.filter(isObject).flatMap((e) => {
    const source = e["rule_source"];
    const ours =
      isObject(source) &&
      (id === undefined ? source["name"] === ruleset : source["id"] === id);
    const type = e["rule_type"];
    return ours &&
      e["enforcement"] === "evaluate" &&
      e["result"] === "fail" &&
      typeof type === "string"
      ? [type]
      : [];
  });
}

export async function summarize(
  github: GitHubRulesets,
  { repo, target, ruleset, targetId, timePeriod }: Subject,
): Promise<Insights> {
  const suites = await github.suites(timePeriod);
  const failing = suites
    .filter(isObject)
    .filter((s) => s["evaluation_result"] === "fail");
  const byRule: Record<string, number> = {};
  const actors = new Set<string>();
  let firings = 0;
  for (const suite of failing) {
    const id = suite["id"];
    if (typeof id !== "number") {
      throw new RulesetError(
        "GitHub listed a rule suite without a numeric id, so its rules cannot be read. Check `gh --version`, then rerun.",
      );
    }
    const fired = firedRules(await github.suite(id), ruleset, targetId);
    if (fired.length === 0) {
      continue;
    }
    firings += 1;
    for (const type of new Set(fired)) {
      byRule[type] = (byRule[type] ?? 0) + 1;
    }
    if (typeof suite["actor_name"] === "string") {
      actors.add(suite["actor_name"]);
    }
  }
  return {
    repo,
    target,
    ruleset,
    timePeriod,
    suites: suites.length,
    firings,
    byRule,
    actors: [...actors].sort(),
    truncated: suites.length >= PAGE,
  };
}
