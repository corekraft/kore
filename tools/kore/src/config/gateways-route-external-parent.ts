import { appRouteExternalParentFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const deliveryComponent = "kore-golden-path-delivery";

export function fields(
  environment: Environment,
  component: string,
): string[][] {
  const external = environment.gateways?.external;
  if (
    component !== deliveryComponent ||
    external === undefined ||
    !featureEnabled(environment, appRouteExternalParentFlag)
  ) {
    return [];
  }
  return [
    ["externalParent.name", external.name],
    ["externalParent.namespace", external.namespace],
  ];
}

export function errors(environment: Environment): string[] {
  if (
    !featureEnabled(environment, appRouteExternalParentFlag) ||
    environment.gateways?.external !== undefined
  ) {
    return [];
  }
  return [
    `${appRouteExternalParentFlag} is on in environment ${environment.name}, which declares no gateways.external for the shared route to name as a parent; add gateways.external with name, namespace, port and issuer to the ${environment.name} overlay, for example kore-gateway-external in kore-system on port 443, or turn ${appRouteExternalParentFlag} off`,
  ];
}
