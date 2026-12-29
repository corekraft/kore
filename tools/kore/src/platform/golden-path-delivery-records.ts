import type { Repository } from "../config/index.js";
import { flagServiceDeliveryValues } from "./golden-path-delivery-flag-service.js";
import { lanesDeliveryValues } from "./golden-path-delivery-lanes.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";

export async function serviceRecordGateValues(repository: Repository) {
  return {
    ...(await undercurrentDeliveryValues(repository)),
    ...(await lanesDeliveryValues(repository)),
    ...(await flagServiceDeliveryValues(repository)),
  };
}
