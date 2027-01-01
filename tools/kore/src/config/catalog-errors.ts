import {
  crdGroupErrors,
  crdNameFormatErrors,
  providerCrdGroupErrors,
} from "./crd-ownership.js";
import { applicationNamespaceErrors } from "./application-namespace-errors.js";
import { takeOwnershipWithoutReason } from "./helm-options.js";
import { componentPatchErrors } from "./patch-validation.js";
import type { Component, Environment } from "./types.js";

export function catalogErrors(
  environment: Environment,
  components: Component[],
): string[] {
  return [
    ...crdGroupErrors(components),
    ...providerCrdGroupErrors(
      environment.provider,
      environment.providerOwnedCRDGroups,
      components,
      environment.features,
    ),
    ...components.flatMap((component) => [
      ...crdNameFormatErrors(component.name, component.ownsCRDs ?? []),
      ...componentPatchErrors(component),
    ]),
    ...components
      .filter((component) => takeOwnershipWithoutReason(component))
      .map(
        (component) =>
          `${component.name}: helm.takeOwnership requires a reason naming what it adopts`,
      ),
    ...applicationNamespaceErrors(components),
  ];
}
