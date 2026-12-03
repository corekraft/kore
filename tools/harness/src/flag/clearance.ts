import type { FileSystem } from "../runtime/index.js";
import { environments, readOverlay } from "./overlay.js";

export const CLEARANCE_FLAG = "flag-activate-accepts-clearance";

export const LOCAL_ENVIRONMENT = "local";

export async function clearanceAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(LOCAL_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return overlay.features[CLEARANCE_FLAG] === true;
}
