import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that makes the two-way check's route stand (ADR 0191, plan 18 Step 3). Off until a
 * person activates it in local; with it off a two-way door routes one-way and the check is only audited.
 */
export const TWO_WAY_FLAG = "decision-two-way-check";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the two-way check on. No overlay means off; a malformed one throws a FlagError. */
export async function decisionTwoWayCheckOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[TWO_WAY_FLAG] === true;
}
