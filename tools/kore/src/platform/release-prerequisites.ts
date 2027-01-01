import {
  featureEnabled,
  platformDnsOn,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { ensureLocalCaTrust } from "../security/index.js";
import { enrollBeforeRelease, enrollSharedGatewayRoute } from "./enrollment.js";
import { waitForKeycloakRealm } from "./keycloak-realm-wait.js";

export async function prepareConfigurationRelease(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  if (
    (component.name === "kore-platform-backstage" ||
      component.name === "kore-canary-prober" ||
      component.name === "kore-signin-test-user" ||
      (component.name === "kore-agent-runtime" &&
        featureEnabled(
          repository.environment,
          "agent-runtime-service-client",
        ))) &&
    platformDnsOn(repository.environment)
  ) {
    await ensureLocalCaTrust(repository, runner, component.namespace);
  }
  await enrollSharedGatewayRoute(repository, runner, component);
  await enrollBeforeRelease(repository, runner, component);
  if (component.name === "kore-platform-backstage") {
    await waitForKeycloakRealm(repository, runner);
  }
}
