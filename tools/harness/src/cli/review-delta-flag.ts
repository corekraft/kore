import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn, REVIEW_DELTA_FLAG } from "./pr-open-review.js";

export async function reviewDeltaOn(context: CommandContext): Promise<boolean> {
  try {
    return await localFlagOn(context, REVIEW_DELTA_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${REVIEW_DELTA_FLAG} was not read, so this review is a full one: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
