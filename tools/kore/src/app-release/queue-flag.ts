import { featureEnabled, type Environment } from "../config/index.js";

export const queueFlag = "app-delivery-queue";

export function queueOn(flags: Pick<Environment, "features">): boolean {
  return featureEnabled(flags, queueFlag);
}
