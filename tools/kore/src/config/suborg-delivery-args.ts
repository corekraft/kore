import {
  featureEnabled,
  platformRecoveryHoldFlag,
  suborgDeliveryProjectFlag,
} from "./features.js";
import type { Repository } from "./types.js";

export function suborgDeliveryArgs(
  repository: Pick<Repository, "environment" | "suborgDelivery">,
  component: string,
): string[] {
  if (component !== "kore-platform-apis") {
    return [];
  }
  const args: string[] = [];
  const repoURL = repository.suborgDelivery?.repoURL;
  if (
    featureEnabled(repository.environment, suborgDeliveryProjectFlag) &&
    repoURL !== undefined
  ) {
    args.push("--set-string", `suborgDelivery.repoURL=${repoURL}`);
  }
  if (featureEnabled(repository.environment, platformRecoveryHoldFlag)) {
    args.push("--set", "maintenanceHold=true");
  }
  return args;
}
