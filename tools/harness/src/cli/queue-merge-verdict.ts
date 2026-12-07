import { FULL_JOB, FULL_WORKFLOW } from "../judge/index.js";
import type { WriteResult } from "../queue/index.js";
import { QueueError, rerunOf, short } from "./queue-error.js";
import type { FullScope, RunView } from "./queue-merge-full.js";

export function verdictOf(
  scope: FullScope,
  view: RunView,
  pr: number,
  head: string,
): WriteResult {
  if (view.headSha !== head) {
    throw new QueueError(
      `the full run ${view.url} for PR #${pr} is for another head (${short(view.headSha)}, not ${short(head)}): nothing lands from it. Rerun \`${rerunOf(scope.named)}\` to plan it again.`,
    );
  }
  const job = view.jobs.find((candidate) => candidate.name === FULL_JOB);
  if (job === undefined) {
    throw new QueueError(
      `the full run ${view.url} for PR #${pr} has no ${FULL_JOB} job, so the full suites did not run on ${short(head)}: check the dispatch gate in ${FULL_WORKFLOW}, then rerun \`${rerunOf(scope.named)}\`.`,
    );
  }
  if (job.conclusion !== "success") {
    throw new QueueError(
      `the full suites failed on PR #${pr} at ${short(head)}: the ${FULL_JOB} job concluded ${job.conclusion ?? "without a conclusion"}. See ${view.url}, fix it, push, then rerun \`${rerunOf(scope.named)}\`.`,
    );
  }
  return { ok: true };
}
