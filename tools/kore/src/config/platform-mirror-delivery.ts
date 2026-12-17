import type { ChartDeliveryValues } from "./chart-delivery.js";
import { featureEnabled } from "./features.js";
import type { Repository } from "./types.js";

const postgresqlImageMirrorFlag = "postgresql-image-mirror";

export function platformMirrorValues(
  repository: Repository,
): Pick<ChartDeliveryValues, "platformMirror"> {
  const mirror = repository.environment.platformMirror;
  return featureEnabled(repository.environment, postgresqlImageMirrorFlag) &&
    mirror
    ? { platformMirror: mirror }
    : {};
}
