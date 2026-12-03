import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";
import { RETRO_FLAG } from "./retro-launch.js";

export function retroFlagOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, RETRO_FLAG);
}
