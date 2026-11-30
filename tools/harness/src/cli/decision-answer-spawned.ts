// The spawn a free-text reply makes in decision answer (#2259, slice 3): starts the one researcher the reply names,
// through applyAnswer and the researcher port, or reports it under --dry-run, writing nothing. Split from
// decision-answer-commands.ts so that file stays within its line budget.
import {
  applyAnswer,
  type AnswerSpawn,
  type AnswerTarget,
} from "../decision/index.js";
import type { Runner } from "../runtime/index.js";
import type { Result } from "./decision-answer-decide.js";
import type { Reported } from "./decision-answer-lines.js";
import { researcherPortOf } from "./decision-answer-researcher.js";

/**
 * Starts the researcher the spawn names, through applyAnswer and the researcher port the runner gives: one spawn
 * for the reply. Under a dry run it reports the spawn it would make and calls nothing. A failed start is an error
 * the command reports.
 */
export async function spawnedOf(
  runner: Runner,
  target: AnswerTarget,
  dryRun: boolean,
  action: AnswerSpawn,
): Promise<Result<Reported>> {
  const named = {
    issue: action.issue,
    name: action.name,
    reason: action.reason,
  };
  if (dryRun) {
    return { value: { ...named, outcome: "would-spawn" } };
  }
  const researcher = researcherPortOf(runner, target.cwd);
  const done = await applyAnswer(runner, target, action, researcher);
  if (!done.ok) {
    return { error: done.error };
  }
  return { value: { ...named, outcome: "spawned" } };
}
