import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const MERGE_STAGE_SPLIT_FLAG = "merge-stage-split";

export async function mergeStageSplitOn(
  context: CommandContext,
): Promise<boolean> {
  if ((await context.deps.root().catch(() => undefined)) === undefined) {
    return false;
  }
  try {
    return await localFlagOn(context, MERGE_STAGE_SPLIT_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `merge-stage-split was not read, so no merge stage split is printed: ${error.message}. Fix the value in infra/environments/local/environment.yaml.\n`,
      );
      return false;
    }
    throw error;
  }
}
