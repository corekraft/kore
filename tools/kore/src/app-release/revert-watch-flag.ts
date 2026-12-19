import { featureEnabled, type Environment } from "../config/index.js";

export const revertWatchFlag = "app-delivery-revert";

export function revertWatchOn(flags: Pick<Environment, "features">): boolean {
  return featureEnabled(flags, revertWatchFlag);
}
