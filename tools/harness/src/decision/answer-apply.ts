// The gh step of a decision answer (plan 18, #2256, #2257, #2258): performs the action decideAnswer chose,
// through the injected runner. An approve or option posts its comment, lifts a paused decision's pause, then
// closes; a reject is performed by applyReject; a hold or a question by applyLabels. A comment that fails
// closes nothing, and a failed step names the rerun, which finishes the rest without posting anything twice.
import type { Runner } from "../runtime/index.js";
import { applyLabels, liftPause } from "./answer-hold-apply.js";
import type { AnswerLabels } from "./answer-hold.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";
import type { AnswerClose, AnswerTarget, ApplyResult } from "./answer.js";
import type { AnswerSpawn } from "./answer-reading.js";
import type { ResearcherPort } from "./answer-researcher.js";

/**
 * Performs an action through gh: a close posts the sender-lined comment, lifts the pause when there is one,
 * then closes. A comment that fails closes nothing. A close that fails after the comment names the rerun,
 * which closes the issue without posting anything new. A spawn starts one researcher through the port (#2259).
 */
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
    return {
      ok: false,
      error:
        commentUrl === undefined
          ? `gh issue close failed for #${number}: ${cause}. Check \`gh auth status\`, then rerun.`
          : `The answer was posted on #${number}, but gh issue close failed: ${cause}. Rerun the answer: it closes the issue and posts nothing new.`,
    };
  }
  return { ok: true, commentUrl };
}

/**
 * Starts the one researcher a free-text reply names, through the port. Nothing is posted or closed: the researcher
 * posts its reading, and the next run acts on that. A failed start names the rerun, which spawns it again.
 */
async function startResearcher(
  runner: Runner,
  target: AnswerTarget,
  researcher: ResearcherPort | undefined,
  action: AnswerSpawn,
): Promise<ApplyResult> {
  if (researcher === undefined) {
    return {
      ok: false,
      error: `No researcher port is wired, so no researcher was started for #${action.issue}. Wire the researcher port into decision answer, then rerun.`,
    };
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
