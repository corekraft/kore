// Starts the principles review at open (#2993): once `pr open` has created the PR and the
// review-at-open flag is on, `harness review run <pr>` starts in the background beside CI and the
// writer's last turn. The tool starts the pane, never the writer. A review that cannot start is a
// warning, never a failed open: the PR exists and `harness review run <pr>` starts the review later.
import { environments, readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";

/** The harness flag (kind harness, local only) that turns the review at open on; off means today's behaviour. */
export const REVIEW_AT_OPEN_FLAG = "review-at-open";

const ENVIRONMENT = "local";
const HARNESS = "skills/bin/harness.mjs";

/** Whether the local overlay turns the flag on. No overlay or no entry means off; a malformed overlay throws a FlagError. */
async function flagOn({ deps }: CommandContext): Promise<boolean> {
  const root = await deps.root();
  if (!(await environments(deps.fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(deps.fs, root, ENVIRONMENT);
  return overlay.features[REVIEW_AT_OPEN_FLAG] === true;
}

/**
 * Starts `harness review run <pr>` detached for the PR at `url` when the flag is on, without waiting for
 * it. Returns the warning to print when the review could not start, naming the fix; undefined when it
 * started or the flag is off.
 */
export async function startReviewAtOpen(
  context: CommandContext,
  url: string,
): Promise<string | undefined> {
  const pr = /\/pull\/(\d+)\s*$/.exec(url.trim())?.[1];
  if (pr === undefined) {
    return undefined;
  }
  const fix = `Start it with \`harness review run ${pr}\`.`;
  try {
    if (!(await flagOn(context))) {
      return undefined;
    }
    const started = await context.deps.runner.run(
      "node",
      [HARNESS, "review", "run", pr],
      { cwd: await context.deps.root(), detached: true },
    );
    return started.code === 0
      ? undefined
      : `the review of PR #${pr} did not start: ${started.stderr.trim() || `exit ${started.code}`}. ${fix}`;
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }
    return `the review of PR #${pr} did not start: ${error.message}. ${fix}`;
  }
}
