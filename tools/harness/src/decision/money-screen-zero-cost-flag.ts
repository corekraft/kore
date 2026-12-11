import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const MONEY_SCREEN_ZERO_COST_FLAG = "decision-money-screen-zero-cost";

const ENVIRONMENT = "local";

export async function decisionMoneyScreenZeroCostOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[MONEY_SCREEN_ZERO_COST_FLAG] === true;
}
