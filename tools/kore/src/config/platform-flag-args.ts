import { flagServiceClientsArgs } from "./platform-keycloak-flag-service.js";
import { secretsApiTestClientArgs } from "./platform-keycloak-secrets-api-test-client.js";
import { keycloakWaitArgs } from "./platform-keycloak-wait.js";
import { startupProbeArgs } from "./platform-startup-probe.js";
import type { Environment } from "./types.js";

export function platformFlagArgs(
  environment: Environment,
  component: string,
): string[] {
  return [
    ...keycloakWaitArgs(environment, component),
    ...startupProbeArgs(environment, component),
    ...flagServiceClientsArgs(environment, component),
    ...secretsApiTestClientArgs(environment, component),
  ];
}
