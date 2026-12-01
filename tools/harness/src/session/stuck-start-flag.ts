import { environments, readOverlay } from "../flag/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";

/**
 * The harness flag that lets a session whose start was lost, with no terminal recorded, free its name once it is stuck
 * (#2848, #2676). Off until a person activates it in local; with it off, isSessionClosed keeps such a record open,
 * routeSession gives main's messages, and reserve never writes closedAt for it, so behaviour stays as main has it.
 */
export const STUCK_START_FLAG = "session-stuck-start-frees";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the stuck-start freeing on. No overlay means off; a malformed one throws a FlagError. */
export async function sessionStuckStartFreesOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[STUCK_START_FLAG] === true;
}

/** The same reader for a command's deps: it resolves the repository root, then reads the local overlay under it. */
export async function sessionStuckStartFreesFor(
  deps: Pick<CliDeps, "fs" | "root">,
): Promise<boolean> {
  return sessionStuckStartFreesOn(deps.fs, await deps.root());
}
