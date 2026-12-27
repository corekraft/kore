import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const CAPABILITY_LINE_BLOCKS_FLAG = "capability-line-blocks";

export async function capabilityLineBlocksOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, CAPABILITY_LINE_BLOCKS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${CAPABILITY_LINE_BLOCKS_FLAG} was not read, so the Capability line check does not block: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
