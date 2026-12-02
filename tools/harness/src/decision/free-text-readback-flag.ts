import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const FREE_TEXT_READBACK_FLAG = "decision-free-text-readback";

const ENVIRONMENT = "local";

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
