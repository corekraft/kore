import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const EVIDENCE_ON_ACTIONS_FLAG = "evidence-on-actions";

export async function evidenceOnActionsOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, EVIDENCE_ON_ACTIONS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${EVIDENCE_ON_ACTIONS_FLAG} was not read, so pr evidence runs on this host: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
