import { fullWorkflowPresent } from "../judge/index.js";
import type { WriteResult } from "../queue/index.js";
import { mergeCommand } from "./judge-merge-commands.js";
import { runFullSuites, type FullScope } from "./queue-merge-full.js";

async function fullSuitesFirst(
  scope: FullScope,
  pr: number,
  head: string,
  flagged: boolean,
): Promise<WriteResult> {
  if (
    flagged &&
    !(await fullWorkflowPresent(
      scope.context.deps.runner,
      scope.root,
      scope.repo,
    ))
  ) {
    return { ok: true };
  }
  return runFullSuites(scope, pr, head);
}

export async function land(
  scope: FullScope,
  pr: number,
  head: string | undefined,
  named: string | undefined,
): Promise<WriteResult> {
  if (head === undefined) {
    return {
      ok: false,
      error: `PR #${pr} is not in this run's read, so it has no planned head to test. Rerun \`harness queue merge\`.`,
    };
  }
  const full = await fullSuitesFirst(scope, pr, head, named !== undefined);
  if (!full.ok) {
    return full;
  }
  const { context } = scope;
  const printed: string[] = [];
  const code = await mergeCommand.run({
    json: false,
    options: named === undefined ? {} : { repo: named },
    operand: String(pr),
    deps: {
      ...context.deps,
      stdout: (text: string) => printed.push(text),
      stderr: (text: string) => printed.push(text),
    },
  });
  return code === 0
    ? { ok: true }
    : { ok: false, error: printed.join("").trim() };
}
