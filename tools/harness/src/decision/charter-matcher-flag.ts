import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const CHARTER_MATCHER_FLAG = "decision-charter-matcher";

const ENVIRONMENT = "local";

export async function decisionCharterMatcherOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[CHARTER_MATCHER_FLAG] === true;
}
