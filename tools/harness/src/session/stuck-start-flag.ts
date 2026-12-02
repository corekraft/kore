import { environments, readOverlay } from "../flag/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";

export const STUCK_START_FLAG = "session-stuck-start-frees";

const ENVIRONMENT = "local";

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

export async function sessionStuckStartFreesFor(
  deps: Pick<CliDeps, "fs" | "root">,
): Promise<boolean> {
  return sessionStuckStartFreesOn(deps.fs, await deps.root());
}
