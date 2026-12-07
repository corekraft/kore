import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const KEEP_MONEY_ONLY_FLAG = "decision-keep-money-only";

const ENVIRONMENT = "local";

export async function decisionKeepMoneyOnlyOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[KEEP_MONEY_ONLY_FLAG] === true;
}
