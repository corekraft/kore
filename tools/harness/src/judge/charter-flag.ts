import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const CHARTER_GUARD_FLAG = "loop-merge-charter-guard";

const ENVIRONMENT = "local";

export async function charterGuardOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[CHARTER_GUARD_FLAG] === true;
}
