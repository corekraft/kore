import { featureEnabled, secretsApiTestClientFlag } from "./features.js";
import type { Environment } from "./types.js";

export function secretsApiTestClientArgs(
  environment: Environment,
  component: string,
): string[] {
  return component === "kore-platform-keycloak" &&
    featureEnabled(environment, secretsApiTestClientFlag)
    ? ["--set", "secretsApiTestClient.enabled=true"]
    : [];
}
