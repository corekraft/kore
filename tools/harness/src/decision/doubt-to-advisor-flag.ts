import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const DOUBT_TO_ADVISOR_FLAG = "decision-doubt-to-advisor";

const ENVIRONMENT = "local";

export async function decisionDoubtToAdvisorOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[DOUBT_TO_ADVISOR_FLAG] === true;
}
