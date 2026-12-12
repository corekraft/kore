import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const READ_CACHE_FLAG = "github-read-cache";

export async function readCacheOn(
  fs: FileSystem,
  base: string,
  flag: string = READ_CACHE_FLAG,
): Promise<boolean> {
  if (!(await environments(fs, base)).includes("local")) {
    return false;
  }
  return (await readOverlay(fs, base, "local")).features[flag] === true;
}
