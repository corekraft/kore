import { FlagError } from "../flag/index.js";
import { runQuickChecks } from "../quick-checks/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const QUICK_CHECKS_FLAG = "pr-open-quick-checks";

export async function quickChecksFlagOn(
  context: CommandContext,
): Promise<boolean> {
  try {
    return await localFlagOn(context, QUICK_CHECKS_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${QUICK_CHECKS_FLAG} was not read, so pr open skips the quick checks: ${error.message}. Fix the local overlay to use it.\n`,
      );
      return false;
    }
    throw error;
  }
}

export async function quickChecksOf(
  context: CommandContext,
  body: string,
): Promise<void> {
  if (!(await quickChecksFlagOn(context))) {
    return;
  }
  await runQuickChecks(context, body);
}
