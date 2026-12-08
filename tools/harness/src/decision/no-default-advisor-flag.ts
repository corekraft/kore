import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const NO_DEFAULT_ADVISOR_FLAG = "decision-no-default-advisor";

const ENVIRONMENT = "local";

export async function decisionNoDefaultAdvisorOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[NO_DEFAULT_ADVISOR_FLAG] === true;
}
