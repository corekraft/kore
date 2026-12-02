import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const RESEARCH_FIRST_FLAG = "decision-research-first";

const ENVIRONMENT = "local";

export async function decisionResearchFirstOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[RESEARCH_FIRST_FLAG] === true;
}
