import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";

const LAUNCH_PROMPT_EXCLUSION_FLAG = "retro-launch-prompt-exclusion";

export function launchPromptExclusionOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, LAUNCH_PROMPT_EXCLUSION_FLAG);
}
