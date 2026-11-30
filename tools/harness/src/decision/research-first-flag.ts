import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/**
 * The harness flag that makes a decision brief's reversibility section carry five lines, one per thing
 * tried (plan 18, #2471). Off until a person activates it in local; with it off a brief parses as it does today.
 */
export const RESEARCH_FIRST_FLAG = "decision-research-first";

const ENVIRONMENT = "local";

/** Whether the local overlay turns the research-first brief on. No overlay means off; a malformed one throws a FlagError. */
export async function decisionResearchFirstOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[RESEARCH_FIRST_FLAG] === true;
}
