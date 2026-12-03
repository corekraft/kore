import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const LLM_SIZE_RELEASE_FLAG = "decision-llm-size-release";

const ENVIRONMENT = "local";

export async function decisionLlmSizeReleaseOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[LLM_SIZE_RELEASE_FLAG] === true;
}
