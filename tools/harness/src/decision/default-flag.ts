import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that lets `decision default` close a due two-way decision (ADR 0191, plan 18 Step 2).
 * Off until a person activates it in local; with it off the default is only audited: it posts and records
 * what it would do, and closes and relabels nothing.
 */
export const DEFAULT_FLAG = "decision-default-on-silence";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the default on. No overlay means off; a malformed one throws a FlagError. */
export async function decisionDefaultOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[DEFAULT_FLAG] === true;
}
