import { join } from "node:path";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";

export const REVIEW_AT_OPEN_FLAG = "review-at-open";
export const REVIEW_DELTA_FLAG = "review-delta";

const ENVIRONMENT = "local";
const HARNESS = "skills/bin/harness.mjs";
const LOG_DIR = ".kore/state";

export async function localFlagOn(
  { deps }: CommandContext,
  flag: string,
): Promise<boolean> {
  return flagOnIn(deps, await deps.root(), flag);
}

async function flagOnIn(
  deps: CliDeps,
  root: string,
  flag: string,
): Promise<boolean> {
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
    const { deps } = context;
    const root = await (deps.reviewRoot?.() ?? deps.root());
    if (!(await flagOnIn(deps, root, REVIEW_AT_OPEN_FLAG))) {
      return undefined;
    }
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
