import { imageTrustErrors } from "./image-trust.js";
import { policyPromotionErrors } from "./policy-promotion.js";
import type { Repository } from "./types.js";

export async function policyErrors(repository: Repository): Promise<string[]> {
  return [
    ...imageTrustErrors(repository),
    ...(await policyPromotionErrors(repository)),
  ];
}
