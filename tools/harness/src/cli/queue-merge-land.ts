import { fullWorkflowPresent } from "../judge/index.js";
import type { WriteResult } from "../queue/index.js";
import { mergeCommand } from "./judge-merge-commands.js";
import { rerunOf } from "./queue-error.js";
import {
  plannedHeadCurrent,
  runFullSuites,
  type FullScope,
} from "./queue-merge-full.js";

async function fullSuitesFirst(
  scope: FullScope,
  pr: number,
  head: string,
): Promise<WriteResult> {
  if (
    scope.named !== undefined &&
    !(await fullWorkflowPresent(
      scope.context.deps.runner,
      scope.root,
      scope.repo,
    ))
  ) {
    return plannedHeadCurrent(scope, pr, head);
  }
  return runFullSuites(scope, pr, head);
}

export async function land(
  scope: FullScope,
  pr: number,
  head: string | undefined,
): Promise<WriteResult> {
  if (head === undefined) {
    return {
      ok: false,
      error: `PR #${pr} is not in this run's read, so it has no planned head to test. Rerun \`${rerunOf(scope.named)}\`.`,
    };
  }
  const full = await fullSuitesFirst(scope, pr, head);
  if (!full.ok) {
    return full;
  }
  const { context, named } = scope;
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
