import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const TWO_WAY_FLAG = "decision-two-way-check";

const ENVIRONMENT = "local";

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
