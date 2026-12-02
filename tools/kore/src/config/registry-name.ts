import { internalGateway } from "./gateways.js";
import { featureEnabled, registryByNameFlag } from "./features.js";
import { platformPlan } from "./platform-domain.js";
import type { Environment } from "./types.js";

export function registryHostname(environment: Environment): string {
  const { domain, organizationId } = platformPlan(environment);
  return `registry.${organizationId}.${domain}`;
}

export function registryByName(environment: Environment): boolean {
  return featureEnabled(environment, registryByNameFlag);
}

export function registryRouteHelmArgs(
  environment: Environment,
  component?: string,
): string[] {
  if (component !== "oci-registry" || !registryByName(environment)) {
    return [];
  }
  return [
    "--set-string",
    `registryRoute.hostname=${registryHostname(environment)}`,
    "--set-string",
    `registryRoute.gateway.name=${internalGateway(environment).name}`,
    "--set-string",
    `registryRoute.gateway.namespace=${internalGateway(environment).namespace}`,
  ];
}
