import type { CommandContext } from "./context.js";
import { boolFlag } from "./flags.js";

export function destroyOptions(context: CommandContext): {
  yes: boolean;
  purgeData: boolean;
  force: boolean;
} {
  return {
    yes: boolFlag(context.parsed, "yes"),
    purgeData: boolFlag(context.parsed, "purge-data"),
    force: boolFlag(context.parsed, "force"),
  };
}
