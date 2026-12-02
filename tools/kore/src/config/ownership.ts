import {
  enabledComponents,
  featureEnabled,
  platformArgocdDeliveryFlag,
} from "./features.js";
import type { Component, Environment, Owner, Repository } from "./types.js";

export function releaseOwner(
  environment: Pick<Environment, "features">,
  component: Pick<Component, "owner">,
): Owner {
  return component.owner === "argocd" &&
    featureEnabled(environment, platformArgocdDeliveryFlag)
    ? "argocd"
    : "kore";
}

export const configDeliveryRelease = "kore-config-delivery";

export function helmInstalledComponents(
  repository: Repository,
  deliveryInstalled: boolean,
): Component[] {
  return enabledComponents(repository).filter(
    (component) =>
      !deliveryInstalled ||
      releaseOwner(repository.environment, component) === "kore",
  );
}
