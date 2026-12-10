import { FlagError } from "../flag/index.js";
import { LIGHT_PATH_FLAG } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export async function lightPathOn(context: CommandContext): Promise<boolean> {
  try {
    return await localFlagOn(context, LIGHT_PATH_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `${LIGHT_PATH_FLAG} was not read, so no sessions per merged change are printed: ${error.message}. Fix the value in infra/environments/local/environment.yaml.\n`,
      );
      return false;
    }
    throw error;
  }
}
