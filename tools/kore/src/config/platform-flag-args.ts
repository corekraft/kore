import { flagServiceClientsArgs } from "./platform-keycloak-flag-service.js";
import { keycloakWaitArgs } from "./platform-keycloak-wait.js";
import type { Environment } from "./types.js";

export function platformFlagArgs(
  environment: Environment,
  component: string,
): string[] {
  return [
    ...keycloakWaitArgs(environment, component),
    ...flagServiceClientsArgs(environment, component),
  ];
}
