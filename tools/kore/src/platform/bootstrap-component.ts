import {
  argocdRegistryTrustFlag,
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import {
  applyChartCredential,
  ensureArgocdRegistryTrust,
  ensureRegistryAuth,
  ensureRegistryTrust,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { waitForApiserverReady } from "./apiserver-ready.js";
import {
  enrollSharedGatewayRoute,
  ensureServiceNamespace,
} from "./enrollment.js";
import { waitForGatekeeperAdmission } from "./gatekeeper-admission.js";
import {
  ensureKeycloakProviderCredentials,
  ensurePortalSecrets,
} from "./portal-secrets.js";
import { assertMetricsServerUnowned } from "./metrics-server-ownership.js";
import { reconcileIfNeeded, type ReconcileOptions } from "./reconcile.js";

const NEEDS_APISERVER: ReadonlySet<string> = new Set([
  "keycloak-operator",
  "agentgateway",
  "istio-cni",
  "ztunnel",
]);

export async function bootstrapComponent(
  repository: Repository,
  runner: Runner,
  component: Component,
  afterGatekeeper: boolean,
  options: ReconcileOptions = {},
): Promise<void> {
  if (afterGatekeeper) {
    await waitForGatekeeperAdmission(repository, runner);
  }
  if (component.name === "oci-registry") {
    await ensureRegistryAuth(repository, runner);
  }
  if (component.name === "metrics-server") {
    await assertMetricsServerUnowned(repository, runner);
  }
  if (NEEDS_APISERVER.has(component.name)) {
    await waitForApiserverReady(repository, runner, component);
  }
  await enrollSharedGatewayRoute(repository, runner, component);
  if (component.name === "kore-agent-substrate") {
    await ensureServiceNamespace(repository, runner);
  }
  await reconcileIfNeeded(repository, runner, component, options);
  if (component.name === "argocd") {
    await applyChartCredential(repository, runner);
    if (featureEnabled(repository.environment, argocdRegistryTrustFlag)) {
      await ensureArgocdRegistryTrust(repository, runner);
    }
  }
  if (component.name === "keycloak-operator") {
    await ensurePortalSecrets(repository, runner);
  }
  if (component.name === "keycloak-provider") {
    await ensureKeycloakProviderCredentials(repository, runner);
  }
  if (component.name === "oci-registry") {
    await ensureRegistryTrust(repository, runner);
  }
}
