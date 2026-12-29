import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

const EVIDENCE_NO_TEST_FAILS_FLAG = "evidence-no-test-fails";

export async function evidenceNoTestFailsOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, EVIDENCE_NO_TEST_FAILS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${EVIDENCE_NO_TEST_FAILS_FLAG} was not read, so a run that ran no test is only reported: ${error.message}. Fix the local overlay, then rerun harness pr evidence.\n`,
      );
      return false;
    }
    throw error;
  }
}
