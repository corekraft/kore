import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const LOOP_SELF_CHANGE_FLAG = "loop-self-change";

const ENVIRONMENT = "local";

export async function loopSelfChangeOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[LOOP_SELF_CHANGE_FLAG] === true;
}
