import { appliedRevisionHeaderFlag, featureEnabled } from "./features.js";
import type { ChartDeliveryValues } from "./chart-delivery-values.js";
import type { Environment } from "./types.js";

export function appliedRevisionValues(
  environment: Pick<Environment, "features">,
  appliedCommit: string | undefined,
): Pick<ChartDeliveryValues, "appliedCommit"> {
  return appliedCommit !== undefined &&
    featureEnabled(environment, appliedRevisionHeaderFlag)
    ? { appliedCommit }
    : {};
}
