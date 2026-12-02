import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const INBOX_RECHECK_FLAG = "decision-inbox-recheck";

const ENVIRONMENT = "local";

export async function decisionInboxRecheckOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[INBOX_RECHECK_FLAG] === true;
}
