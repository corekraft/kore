import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that lets a decision brief name the earlier decision it supersedes (#2777, ADR 0191). Off until a
 * person activates it in local; with it off, decision post brief refuses --supersedes, and flow ladder ignores
 * decision.superseded, so both print and count as main does.
 */
export const SUPERSEDES_FLAG = "decision-supersedes";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the supersession on. No overlay means off; a malformed one throws a FlagError. */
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
