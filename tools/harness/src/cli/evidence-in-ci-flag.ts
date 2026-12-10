import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const EVIDENCE_IN_CI_FLAG = "evidence-in-ci";

export async function evidenceInCiOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, EVIDENCE_IN_CI_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${EVIDENCE_IN_CI_FLAG} was not read, so pr open runs its checks on this host: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
