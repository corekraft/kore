import type { Runner } from "../runtime/index.js";
import {
  CI_JOB,
  coverage,
  FULL_WORKFLOW,
  job,
  type Checks,
  type GatherTarget,
  type PrView,
} from "./checks.js";
import { principlesCheck } from "./checks-review.js";

export interface AppChecks {
  checks: Checks;
  unverified: string[];
}

const ABSENT_NOTE = `full run: ${FULL_WORKFLOW} not on the default branch yet`;
const NOT_FOUND = /HTTP 404\b/;

export async function fullWorkflowPresent(
  runner: Runner,
  root: string,
  repo: string,
): Promise<boolean> {
  const read = await runner.run(
    "gh",
    ["api", `repos/${repo}/contents/.github/workflows/${FULL_WORKFLOW}`],
    { cwd: root },
  );
  return read.code === 0 || !NOT_FOUND.test(read.stderr);
}

export async function gatherAppChecks(
  runner: Runner,
  root: string,
  target: GatherTarget,
  view: PrView,
  reviewers: readonly string[],
): Promise<AppChecks> {
  const present = await fullWorkflowPresent(runner, root, target.repo);
  const ci = job(view, CI_JOB);
  const principlesReview = await principlesCheck(
    { runner, root, repo: target.repo },
    view,
    reviewers,
    target.carry,
    target.trust,
  );
  if (!present) {
    return {
      checks: { ci, coverage: ci, principlesReview },
      unverified: [ABSENT_NOTE],
    };
  }
  return {
    checks: {
      ci,
      coverage: await coverage(runner, root, target, view),
      principlesReview,
    },
    unverified: [],
  };
}
