import type { Runner } from "../runtime/index.js";
import { applyLabels, liftPause } from "./answer-hold-apply.js";
import type { AnswerLabels } from "./answer-hold.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";
import type { AnswerClose, AnswerTarget, ApplyResult } from "./answer.js";
import type { AnswerSpawn } from "./answer-reading.js";
import type { ResearcherPort } from "./answer-researcher.js";

export async function applyAnswer(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerClose | AnswerReject | AnswerLabels | AnswerSpawn,
  researcher?: ResearcherPort,
): Promise<ApplyResult> {
  if (action.outcome === "reject") {
    return applyReject(runner, target, action);
  }
  if (action.outcome === "labels") {
    return applyLabels(runner, target, action);
  }
  if (action.outcome === "spawn") {
    return startResearcher(runner, target, researcher, action);
  }
  const number = String(action.issue);
  let commentUrl: string | undefined;
  if (action.comment !== undefined) {
    const posted = await runner.run(
      "gh",
      ["issue", "comment", number, "--repo", target.repo, "--body-file", "-"],
      { cwd: target.cwd, input: action.comment },
    );
    if (posted.code !== 0) {
      return {
        ok: false,
        error: `gh issue comment failed for #${number}: ${posted.stderr.trim()}. Check \`gh auth status\`, then rerun; nothing was closed.`,
      };
    }
    commentUrl = posted.stdout.trim();
  }
  if (action.resume === true) {
    const lifted = await liftPause(runner, target, action.issue);
    if (lifted !== undefined) {
      return { ok: false, error: lifted };
    }
  }
  const closed = await runner.run(
    "gh",
    ["issue", "close", number, "--repo", target.repo],
    { cwd: target.cwd },
  );
  if (closed.code !== 0) {
    const cause = closed.stderr.trim();
    const rerun = target.rerun ?? "the answer";
    return {
      ok: false,
      error:
        commentUrl === undefined
          ? `gh issue close failed for #${number}: ${cause}. Check \`gh auth status\`, then rerun ${rerun}.`
          : `The answer was posted on #${number}, but gh issue close failed: ${cause}. Rerun ${rerun}: it closes the issue and posts nothing new.`,
    };
  }
  return { ok: true, commentUrl };
}

async function startResearcher(
  runner: Runner,
  target: AnswerTarget,
  researcher: ResearcherPort | undefined,
  action: AnswerSpawn,
): Promise<ApplyResult> {
  if (researcher === undefined) {
    throw new Error(
      `No researcher port is wired for the spawn on #${action.issue}: applyAnswer was called without one, a programming error in decision answer.`,
    );
  }
  if (action.resume === true) {
    const lifted = await liftPause(runner, target, action.issue);
    if (lifted !== undefined) {
      return { ok: false, error: lifted };
    }
  }
  const started = await researcher.spawn({
    name: action.name,
    brief: action.brief,
  });
  if (!started.ok) {
    return {
      ok: false,
      error: `${started.error}. Nothing was posted on #${action.issue}; rerun the answer to spawn its researcher again.`,
    };
  }
  return { ok: true, commentUrl: undefined };
}
