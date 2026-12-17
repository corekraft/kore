import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface RegistryPort {
  holdsDigest(reference: string): Promise<boolean>;
}

export async function checkRegistryHoldsDigest(
  reference: string,
  registry: RegistryPort,
): Promise<ItemResult> {
  if (await registry.holdsDigest(reference)) {
    return passed("registry-holds-digest");
  }
  return failed(
    "registry-holds-digest",
    `the vps registry does not hold ${reference}, so the bump cannot deploy it. To fix: copy the candidate digest into the vps registry with its signatures, then rerun the check`,
  );
}
