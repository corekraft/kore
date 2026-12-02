import { join } from "node:path";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";

export const REVIEW_AT_OPEN_FLAG = "review-at-open";
/** The flag that gives a re-review the last verdict and only the change since it (`review run`). */
export const REVIEW_DELTA_FLAG = "review-delta";

const ENVIRONMENT = "local";
const HARNESS = "skills/bin/harness.mjs";
const LOG_DIR = ".kore/state";

/** Whether the named flag is on in the local overlay; false with no local environment or no such flag. */
export async function localFlagOn(
  { deps }: CommandContext,
  flag: string,
): Promise<boolean> {
  const root = await deps.root();
  if (!(await environments(deps.fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(deps.fs, root, ENVIRONMENT);
  return overlay.features[flag] === true;
}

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
    if (!(await localFlagOn(context, REVIEW_AT_OPEN_FLAG))) {
      return undefined;
    }
    const { deps } = context;
    const root = await deps.root();
    if (!(await deps.fs.exists(join(root, HARNESS)))) {
      return failed(`${HARNESS} is not built; run \`mise run harness-build\``);
    }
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
