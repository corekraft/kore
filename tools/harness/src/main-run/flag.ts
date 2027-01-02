import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const MAIN_GROUP_RUN_FLAG = "main-group-run";

const ENVIRONMENT = "local";

export async function mainGroupRunOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[MAIN_GROUP_RUN_FLAG] === true;
}
