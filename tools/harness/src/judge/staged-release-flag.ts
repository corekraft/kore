import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";

export const STAGED_RELEASE_FLAG = "judge-staged-release";

export function stagedReleaseOn(
  fs: FileSystem,
  main: string | undefined,
): Promise<boolean> {
  return main === undefined
    ? Promise.resolve(false)
    : localFlagOn(fs, main, STAGED_RELEASE_FLAG);
}
