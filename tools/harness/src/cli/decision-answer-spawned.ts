// The spawn a free-text reply makes in decision answer (#2259, slice 3): starts the one researcher the reply names,
// through applyAnswer and the researcher port, or reports it under --dry-run, writing nothing. Split from
// decision-answer-commands.ts so that file stays within its line budget.
import {
  applyAnswer,
  PAUSED_DECISION_LABEL,
  type AnswerSpawn,
  type AnswerTarget,
} from "../decision/index.js";
import type { CliDeps } from "../runtime/index.js";
import { SessionRegistry } from "../session/index.js";
import type { Result } from "./decision-answer-decide.js";
import type { Reported } from "./decision-answer-lines.js";
import { researcherPortOf } from "./decision-answer-researcher.js";

/**
 * The labels a live spawn or a dry run of one removes: decision:paused when the spawn lifts a paused decision's pause,
 * which applyAnswer does before the researcher starts. A rerun lifts nothing, so its report never calls this.
 */
function removedOf(action: AnswerSpawn): string[] {
  return action.resume === true ? [PAUSED_DECISION_LABEL] : [];
}

/**
 * Starts the researcher the spawn names, through applyAnswer and the researcher port the runner gives: one spawn
 * for the reply. A rerun finds the reply's researcher by its session name in the session registry: whether that
 * session is still open or has closed, the rerun starts nothing and reports it already spawned, under a dry run
 * too, with closed set once it has closed, since a closed session posted no reading the rerun could read. Under a
 * dry run it otherwise reports the spawn it would make and calls nothing. A failed start is an error the command
 * reports.
 */
export async function spawnedOf(
  deps: CliDeps,
  target: AnswerTarget,
  dryRun: boolean,
  action: AnswerSpawn,
): Promise<Result<Reported>> {
  const named = {
    issue: action.issue,
    name: action.name,
    reason: action.reason,
  };
  const sessions = await SessionRegistry.open(deps);
  const existing = await sessions.read(action.name);
  if (existing !== undefined) {
    return {
      value: {
        ...named,
        outcome: "already-spawned",
        closed: existing.closedAt !== undefined,
      },
    };
  }
  if (dryRun) {
    return {
      value: { ...named, outcome: "would-spawn", remove: removedOf(action) },
    };
  }
  const researcher = researcherPortOf(deps.runner, target.cwd, deps.fs);
  const done = await applyAnswer(deps.runner, target, action, researcher);
  if (!done.ok) {
    return { error: done.error };
  }
  return {
    value: { ...named, outcome: "spawned", remove: removedOf(action) },
  };
}
