import { apiserverReadyFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const operatorStartupFailureThreshold = 30;

export function keycloakOperatorProbeHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
): string[] {
  if (
    component !== "keycloak-operator" ||
    !featureEnabled(environment, apiserverReadyFlag)
  ) {
    return [];
  }
  return [
    "--set",
    `operator.startupProbe.failureThreshold=${operatorStartupFailureThreshold}`,
  ];
}
