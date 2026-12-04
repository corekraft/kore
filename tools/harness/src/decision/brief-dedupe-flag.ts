import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const BRIEF_DEDUPE_FLAG = "decision-brief-dedupe";

const ENVIRONMENT = "local";

export async function decisionBriefDedupeOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[BRIEF_DEDUPE_FLAG] === true;
}
