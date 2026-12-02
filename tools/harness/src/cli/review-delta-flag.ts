import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn, REVIEW_DELTA_FLAG } from "./pr-open-review.js";

/**
 * Whether `review run` gives a re-review the last verdict and only the change since it. An overlay that
 * cannot be read is off with a warning, so the review still runs, as a full one.
 */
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
