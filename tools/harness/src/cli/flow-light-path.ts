import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export async function lightPathOn(context: CommandContext): Promise<boolean> {
  try {
    return await localFlagOn(context, "light-path");
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `light-path was not read, so no sessions per merged change are printed: ${error.message}. Fix the value in infra/environments/local/environment.yaml.\n`,
      );
      return false;
    }
    throw error;
  }
}
