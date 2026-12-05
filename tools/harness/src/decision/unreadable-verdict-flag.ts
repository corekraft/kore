import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const UNREADABLE_VERDICT_FLAG = "decision-unreadable-verdict";

const ENVIRONMENT = "local";

export async function decisionUnreadableVerdictOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[UNREADABLE_VERDICT_FLAG] === true;
}
