import type { Repository } from "../config/index.js";

const flagServiceFlag = "flag-service";

export async function flagServiceDeliveryValues(
  repository: Repository,
): Promise<{ flagServiceDelivery?: true }> {
  return repository.environment.features?.[flagServiceFlag] === true
    ? { flagServiceDelivery: true }
    : {};
}
