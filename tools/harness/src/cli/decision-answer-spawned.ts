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

function removedOf(action: AnswerSpawn): string[] {
  return action.resume === true ? [PAUSED_DECISION_LABEL] : [];
}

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
