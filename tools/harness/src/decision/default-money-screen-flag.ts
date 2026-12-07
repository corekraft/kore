import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const DEFAULT_MONEY_SCREEN_FLAG = "decision-default-money-screen";

const ENVIRONMENT = "local";

export async function decisionDefaultMoneyScreenOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[DEFAULT_MONEY_SCREEN_FLAG] === true;
}
