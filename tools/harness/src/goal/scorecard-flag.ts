import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const LOOP_SCORECARD_FLAG = "loop-scorecard";

const ENVIRONMENT = "local";

export async function loopScorecardOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[LOOP_SCORECARD_FLAG] === true;
}
