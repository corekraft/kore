import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";

export const ACTIVATION_FLAG = "judge-activation";

export function activationOn(
  fs: FileSystem,
  main: string | undefined,
): Promise<boolean> {
  return main === undefined
    ? Promise.resolve(false)
    : localFlagOn(fs, main, ACTIVATION_FLAG);
}
