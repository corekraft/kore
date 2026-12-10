import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";

export const MERGE_STAGE_SPLIT_FLAG = "merge-stage-split";

export function mergeStageSplitOn(context: CommandContext): Promise<boolean> {
  return localFlagOn(context, MERGE_STAGE_SPLIT_FLAG);
}
