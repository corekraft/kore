import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";

export const PATTERN_NONE_FLAG = "judge-pattern-none";

export function patternNoneOn(
  fs: FileSystem,
  main: string | undefined,
): Promise<boolean> {
  return main === undefined
    ? Promise.resolve(false)
    : localFlagOn(fs, main, PATTERN_NONE_FLAG);
}
