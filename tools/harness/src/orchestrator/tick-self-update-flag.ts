import { localFlagOn } from "./local-flag.js";
import type { FileSystem } from "../runtime/index.js";

export const TICK_SELF_UPDATE_FLAG = "tick-self-update";

export function tickSelfUpdateOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, TICK_SELF_UPDATE_FLAG);
}
