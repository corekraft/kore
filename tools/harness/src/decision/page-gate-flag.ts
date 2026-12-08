import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const OWNER_PAGE_GATE_FLAG = "owner-page-gate";

const ENVIRONMENT = "local";

export async function ownerPageGateOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[OWNER_PAGE_GATE_FLAG] === true;
}
