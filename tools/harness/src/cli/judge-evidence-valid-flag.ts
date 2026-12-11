import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const JUDGE_EVIDENCE_VALID_FLAG = "judge-evidence-valid";

export async function judgeEvidenceValidOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, JUDGE_EVIDENCE_VALID_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${JUDGE_EVIDENCE_VALID_FLAG} was not read, so the precheck checks only that the evidence is present: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
