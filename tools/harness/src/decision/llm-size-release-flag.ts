import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that lets the reserved matcher release an LLM size question with no credential
 * word (ADR 0206, brief #2756 option D). Off in every environment; a person activates it in local
 * only after a live outcome is recorded. With it off every question keeps today's reserved result.
 */
export const LLM_SIZE_RELEASE_FLAG = "decision-llm-size-release";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the release on. No overlay means off; a malformed one throws a FlagError. */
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
