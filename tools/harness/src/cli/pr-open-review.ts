// Starts the principles review at open (#2993): once `pr open` has created the PR and the
// review-at-open flag is on, `harness review run <pr>` starts in the background beside CI and the
// writer's last turn. The tool starts the pane, never the writer. A review that cannot start is a
// warning, never a failed open: the PR exists and `harness review run <pr>` starts the review later.
import { join } from "node:path";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";

/** The harness flag (kind harness, local only) that turns the review at open on; off means today's behaviour. */
export const REVIEW_AT_OPEN_FLAG = "review-at-open";

const ENVIRONMENT = "local";
const HARNESS = "skills/bin/harness.mjs";
/** Where the background review writes its output, under the checkout root; the file is named in `pr open --help`. */
const LOG_DIR = ".kore/state";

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
 * started or the flag is off. A started review's output is in .kore/state/review-at-open-<pr>.log.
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
  const failed = (reason: string) =>
    `the review of PR #${pr} did not start: ${reason}. ${fix}`;
  try {
    if (!(await flagOn(context))) {
      return undefined;
    }
    const { deps } = context;
    const root = await deps.root();
    // A detached child reports nothing back, so the one launch failure seen here is a missing bundle.
    if (!(await deps.fs.exists(join(root, HARNESS)))) {
      return failed(`${HARNESS} is not built; run \`mise run harness-build\``);
    }
    // The review's own output goes to a log file, so a review that dies after launch leaves its reason there.
    const log = `${LOG_DIR}/review-at-open-${pr}.log`;
    const started = await deps.runner.run(
      "sh",
      [
        "-c",
        `mkdir -p ${LOG_DIR} && exec node ${HARNESS} review run ${pr} >> ${log} 2>&1`,
      ],
      { cwd: root, detached: true },
    );
    return started.code === 0
      ? undefined
      : failed(started.stderr.trim() || `exit ${started.code}`);
  } catch (error) {
    if (error instanceof FlagError) {
      return failed(error.message);
    }
    throw error;
  }
}
