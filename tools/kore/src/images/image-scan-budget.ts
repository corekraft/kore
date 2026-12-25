import type { CommandResult, ScanDeps } from "./image-scan-runner.js";

export const commandLimitMs = 5 * 60 * 1000;
export const scanBudgetMs = 10 * 60 * 1000;
const scanBudgetFile = "scan-budget.json";

export interface Invocation {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export type BudgetedRun = { result: CommandResult } | { problem: string };

export function runWithinBudget(
  deps: ScanDeps,
  outDir: string,
  tool: string,
  invocation: Invocation,
): BudgetedRun {
  const path = `${outDir}/${scanBudgetFile}`;
  const used = budgetUsedMs(deps.readText(path));
  if (Number.isNaN(used)) {
    return { problem: `The scan budget file ${path} cannot be read.` };
  }
  const remainingMs = scanBudgetMs - used;
  if (remainingMs <= 0) {
    return {
      problem: `The scan budget of the job is used up before ${tool} starts. The time used is kept in ${path}.`,
    };
  }
  const result = deps.run(invocation.command, invocation.args, {
    timeoutMs: Math.min(commandLimitMs, remainingMs),
    env: invocation.env,
  });
  deps.write(path, JSON.stringify({ usedMs: used + result.durationMs }));
  return { result };
}

function budgetUsedMs(stored: string | undefined): number {
  if (stored === undefined) {
    return 0;
  }
  try {
    const { usedMs } = JSON.parse(stored) as { usedMs?: unknown };
    return typeof usedMs === "number" && usedMs >= 0 ? usedMs : Number.NaN;
  } catch {
    return Number.NaN;
  }
}
