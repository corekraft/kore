import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";

export const TICK_FLAG = "orchestrator-tick";

export function tickFlagOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, TICK_FLAG);
}
