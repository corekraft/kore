import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const INBOX_COUNTER_FLAG = "decision-inbox-counter";

const ENVIRONMENT = "local";

export async function decisionInboxCounterOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[INBOX_COUNTER_FLAG] === true;
}
