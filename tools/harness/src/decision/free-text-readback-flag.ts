import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that makes the decision answer's reading rules act: a reading a session posted on a decision
 * closes it, and free text with no reading after it starts one researcher to read it back (#2259). Off until a
 * person activates it in local; with it off the answer is main's, and free text is reported not handled yet.
 */
export const FREE_TEXT_READBACK_FLAG = "decision-free-text-readback";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the free-text readback on. No overlay means off; a malformed one throws a FlagError. */
export async function decisionFreeTextReadbackOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[FREE_TEXT_READBACK_FLAG] === true;
}
