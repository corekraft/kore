import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const PR_DECLARATION_BLOCKS_FLAG = "pr-declaration-blocks";

export async function prDeclarationBlocksOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, PR_DECLARATION_BLOCKS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${PR_DECLARATION_BLOCKS_FLAG} was not read, so the declaration audit does not block: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}
