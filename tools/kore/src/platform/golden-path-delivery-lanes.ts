import type { Repository } from "../config/index.js";

export async function lanesDeliveryValues(
  repository: Repository,
): Promise<{ heldServices?: string[] }> {
  return repository.environment.features?.["lanes-delivery"] === true
    ? {}
    : { heldServices: ["lanes"] };
}
