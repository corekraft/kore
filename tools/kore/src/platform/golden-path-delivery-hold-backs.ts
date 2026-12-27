import type { Repository } from "../config/index.js";
import { flagServiceDeliveryValues } from "./golden-path-delivery-flag-service.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";

export async function heldBackServiceValues(
  repository: Repository,
): Promise<{ undercurrentDelivery?: true; flagServiceDelivery?: true }> {
  return {
    ...(await undercurrentDeliveryValues(repository)),
    ...(await flagServiceDeliveryValues(repository)),
  };
}
