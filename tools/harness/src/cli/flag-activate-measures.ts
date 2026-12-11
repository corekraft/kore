import { measuringRule, type Overlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const MEASURES_LOCAL_FLAG = "flag-activate-measures-local";

export async function measuringOn(
  context: CommandContext,
  base: string,
  flag: string,
  overlay: Overlay,
): Promise<boolean> {
  if (!(await localFlagOn(context, MEASURES_LOCAL_FLAG))) {
    return false;
  }
  const measures = await measuringRule(context.deps.fs, base);
  return measures(flag, overlay);
}
