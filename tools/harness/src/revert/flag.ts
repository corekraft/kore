import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const REVERT_FLAG = "automatic-revert";

const ENVIRONMENT = "local";

export async function revertFlagOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[REVERT_FLAG] === true;
}
