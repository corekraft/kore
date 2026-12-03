import { featureEnabled, keycloakWaitFlag } from "./features.js";
import type { Environment } from "./types.js";

export function keycloakWaitArgs(
  environment: Environment,
  component: string,
): string[] {
  return component === "kore-platform-backstage" &&
    featureEnabled(environment, keycloakWaitFlag)
    ? ["--set", "keycloakWait=true"]
    : [];
}
