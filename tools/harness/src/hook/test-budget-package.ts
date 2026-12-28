import type { BudgetReport, ShardRecord } from "./test-budget-reporter.js";

const PACKAGE_MS = 120_000;
const HARNESS_PACKAGE_MS = 240_000;
const HARNESS_SHARD_MS = 150_000;
const HARNESS_PACKAGE = "tools/harness";
const KORE_SHARD_MS = 75_000;
const KORE_PACKAGE = "tools/kore";

const MOCK_RULE = "(unit tests mock everything outside the unit)";

const whole = (ms: number) => String(Math.round(ms));

interface PackageLimit {
  limit: number;
  budget: string;
  rule: string;
}

function packageLimitOf(
  packageDir: string,
  shard: ShardRecord | undefined,
): PackageLimit {
  if (packageDir === KORE_PACKAGE && shard !== undefined) {
    return { limit: KORE_SHARD_MS, budget: "shard budget", rule: MOCK_RULE };
  }
  if (packageDir !== HARNESS_PACKAGE) {
    return { limit: PACKAGE_MS, budget: "package budget", rule: MOCK_RULE };
  }
  if (shard === undefined) {
    return {
      limit: HARNESS_PACKAGE_MS,
      budget: "package budget",
      rule: MOCK_RULE,
    };
  }
  return { limit: HARNESS_SHARD_MS, budget: "shard budget", rule: MOCK_RULE };
}

export function packageProblems(
  report: BudgetReport,
  lists: Map<string, string[]>,
  packageDir: string,
): string[] {
  const everyListEmpty = [...lists.values()].every((e) => e.length === 0);
  if (!everyListEmpty || report.files.length === 0) {
    return [];
  }
  const total = report.runMs;
  const { limit, budget, rule } = packageLimitOf(packageDir, report.shard);
  const run =
    report.shard === undefined
      ? "unit run"
      : `unit run of shard ${report.shard.index}/${report.shard.count}`;
  return total > limit
    ? [
        `test-budget: the ${packageDir} ${run} took ${whole(total)} ms, ${whole(total - limit)} ms over the ${limit} ms ${budget}, startup and global setup included; the slowest specs are printed above, so speed those up or split them ${rule}`,
      ]
    : [];
}
