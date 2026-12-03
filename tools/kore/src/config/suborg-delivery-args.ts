import { featureEnabled, suborgDeliveryProjectFlag } from "./features.js";
import type { Repository } from "./types.js";

export function suborgDeliveryArgs(
  repository: Pick<Repository, "environment" | "suborgDelivery">,
  component: string,
): string[] {
  const repoURL = repository.suborgDelivery?.repoURL;
  return featureEnabled(repository.environment, suborgDeliveryProjectFlag) &&
    component === "kore-platform-apis" &&
    repoURL !== undefined
    ? ["--set-string", `suborgDelivery.repoURL=${repoURL}`]
    : [];
}
