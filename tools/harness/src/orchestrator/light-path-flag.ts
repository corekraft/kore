import { LIGHT_PATH_FLAG } from "../judge/index.js";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";

export function lightPathFlagOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, LIGHT_PATH_FLAG);
}
