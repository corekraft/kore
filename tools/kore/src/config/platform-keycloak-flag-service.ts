import { featureEnabled, flagServiceFlag } from "./features.js";
import type { Environment } from "./types.js";

export function flagServiceClientsArgs(
  environment: Environment,
  component: string,
): string[] {
  return component === "kore-platform-keycloak" &&
    featureEnabled(environment, flagServiceFlag)
    ? ["--set", "flagServiceClients.enabled=true"]
    : [];
}
