import { featureEnabled, type Environment } from "../config/index.js";

const revertWindowFlag = "app-delivery-revert";
const defaultWindowMinutes = 15;
const minimumWindowMinutes = 15;

export interface WindowedRelease {
  metadata: { name: string };
  spec: { revertWindowMinutes?: unknown };
}

export function revertWindowOn(flags: Pick<Environment, "features">): boolean {
  return featureEnabled(flags, revertWindowFlag);
}

export function effectiveWindowMinutes(record: WindowedRelease): number {
  const name = record.metadata.name;
  const minutes = record.spec.revertWindowMinutes;
  if (minutes === undefined) {
    return defaultWindowMinutes;
  }
  if (typeof minutes !== "number" || !Number.isInteger(minutes)) {
    throw new Error(
      `the revert window of ${name} in spec.revertWindowMinutes is not a whole number of minutes. To fix: set spec.revertWindowMinutes in the release file of ${name} to a whole number of minutes, 15 or more`,
    );
  }
  if (minutes < minimumWindowMinutes) {
    throw new Error(
      `the revert window of ${name} is ${minutes} minutes, which is below the ${minimumWindowMinutes} minute minimum. The revert window is never lowered below ${minimumWindowMinutes} minutes. To fix: set spec.revertWindowMinutes in the release file of ${name} to ${minimumWindowMinutes} or more, or remove it to keep the ${defaultWindowMinutes} minute default`,
    );
  }
  return minutes;
}
