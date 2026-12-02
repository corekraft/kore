import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const SUPERSEDES_FLAG = "decision-supersedes";

const ENVIRONMENT = "local";

export async function decisionSupersedesOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[SUPERSEDES_FLAG] === true;
}
