import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that makes the decision inbox hold a brief whose Resume state is stale against main (plan 18,
 * #2232). Off until a person activates it in local; with it off the inbox lists every brief as it does today.
 */
export const INBOX_RECHECK_FLAG = "decision-inbox-recheck";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the inbox re-check on. No overlay means off; a malformed one throws a FlagError. */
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
