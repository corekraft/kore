import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

const FLAG_ENVIRONMENT = "local";

export async function localFlagOn(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<boolean> {
  try {
    if (!(await environments(fs, root)).includes(FLAG_ENVIRONMENT)) {
      return false;
    }
    const overlay = await readOverlay(fs, root, FLAG_ENVIRONMENT);
    return overlay.features[flag] === true;
  } catch {
    return false;
  }
}
