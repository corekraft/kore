import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that makes the decision inbox show each row's strongest counter-argument and its challenger
 * kind (plan 18, #2636). Off until a person activates it in local; with it off the inbox renders as it does today.
 */
export const INBOX_COUNTER_FLAG = "decision-inbox-counter";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the inbox counter-argument line on. No overlay means off; a malformed one throws a FlagError. */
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
