import type { CommandResult, ScanDeps } from "./image-scan-runner.js";

export const toolBudgetMs = 5 * 60 * 1000;
export const wholeRunBudgetMs = 8 * 60 * 1000;
const scanBudgetFile = "scan-budget.json";

export interface Invocation {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export type BudgetedRun = { result: CommandResult } | { problem: string };

export class ToolFailure extends Error {
  readonly original: unknown;

  constructor(original: unknown) {
    super("A scan tool did not complete.");
    this.original = original;
  }
}

export function runWithinBudget(
  deps: ScanDeps,
  outDir: string,
  tool: string,
  invocation: Invocation,
): BudgetedRun {
  const path = `${outDir}/${scanBudgetFile}`;
  const runId = runIdentity(deps);
  const used = budgetUsedMs(deps.readText(path), runId);
  if (Number.isNaN(used)) {
    return {
      problem: `The scan budget file ${path} cannot be read. ${fixFor(path)}`,
    };
  }
  const remainingMs = wholeRunBudgetMs - used;
  if (remainingMs <= 0) {
    return {
      problem: `The scan budget of the job is used up before ${tool} starts. The time used is kept in ${path}. ${fixFor(path)}`,
    };
  }
  let result: CommandResult;
  try {
    result = deps.run(invocation.command, invocation.args, {
      timeoutMs: Math.min(toolBudgetMs, remainingMs),
      env: invocation.env,
    });
  } catch (error) {
    throw new ToolFailure(error);
  }
  deps.write(path, JSON.stringify({ runId, usedMs: used + result.durationMs }));
  return { result };
}

function runIdentity(deps: ScanDeps): string {
  const environment = deps.environment();
  const runId = environment.GITHUB_RUN_ID;
  const attempt = environment.GITHUB_RUN_ATTEMPT;
  return runId !== undefined && attempt !== undefined
    ? `github-${runId}-${attempt}`
    : `process-${deps.processId()}`;
}

function budgetUsedMs(stored: string | undefined, runId: string): number {
  if (stored === undefined) {
    return 0;
  }
  try {
    const { runId: storedRunId, usedMs } = JSON.parse(stored) as {
      runId?: unknown;
      usedMs?: unknown;
    };
    if (typeof usedMs !== "number" || usedMs < 0) {
      return Number.NaN;
    }
    return storedRunId === runId ? usedMs : 0;
  } catch {
    return Number.NaN;
  }
}

function fixFor(path: string): string {
  return `Delete ${path} or use a new output folder, then scan again.`;
}
