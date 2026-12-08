import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const START_ADVISOR_FLAG = "decision-start-advisor";

const ENVIRONMENT = "local";

export async function decisionStartAdvisorOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[START_ADVISOR_FLAG] === true;
}
