import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";

export const BRANCH_NOTICE_FLAG = "behind-main-notice";

export function branchNoticeFlagOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, BRANCH_NOTICE_FLAG);
}
