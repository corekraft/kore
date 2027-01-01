import { orderedComponents } from "./order.js";
import type { Component, Environment, Repository } from "./types.js";

export function featureEnabled(
  environment: Pick<Environment, "features">,
  flag: string,
): boolean {
  return environment.features?.[flag] === true;
}

export function featureHelmArgs(
  environment: Pick<Environment, "features">,
): string[] {
  return Object.entries(environment.features ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([flag, on]) => ["--set", `features.${flag}=${on}`]);
}

export const renderSkipsFlagOffFlag = "render-skips-flag-off";

export const argocdRegistryTrustFlag = "argocd-registry-trust";

export const ingressFlag = "ingress-agentgateway";

export const recordOrganizationHostFlag = "record-organization-host";

export const gatewayClassChangeFlag = "gateway-class-change-release";

export const gatewayRollbackOrderFlag = "gateway-rollback-order";

export const agentgatewayMeshEnrollmentFlag = "agentgateway-mesh-enrollment";

export const overlayMirrorValuesFlag = "overlay-mirror-values";

export const managedEmptyTargetCheckFlag = "managed-empty-target-check";

export const overlayRealDomainFlag = "overlay-real-domain";

export const overlayRealDomainProdFlag = "overlay-real-domain-prod";

export function gatewayClassName(
  environment: Pick<Environment, "features">,
): string {
  return featureEnabled(environment, ingressFlag) ? "agentgateway" : "istio";
}

export function componentGatedOff(
  environment: Pick<Environment, "features" | "componentsOff">,
  component: Pick<Component, "name" | "featureFlag">,
): boolean {
  return (
    environment.componentsOff?.includes(component.name) === true ||
    (component.featureFlag !== undefined &&
      !featureEnabled(environment, component.featureFlag))
  );
}

export const platformDnsComponent = "kore-platform-dns";

export function platformDnsOn(
  environment: Pick<Environment, "features" | "componentsOff">,
): boolean {
  return !componentGatedOff(environment, { name: platformDnsComponent });
}

const NAMESPACED_ENTRY = /^([a-z0-9-]+):(deployment\/[a-z0-9.-]+)$/;

export function namespacedEntry(
  entry: string,
): { namespace: string; resource: string } | undefined {
  const [, namespace, resource] = NAMESPACED_ENTRY.exec(entry) ?? [];
  return namespace === undefined || resource === undefined
    ? undefined
    : { namespace, resource };
}

export function readinessGatedOff(
  environment: Pick<Environment, "features">,
  component: {
    readinessFlags?: Record<string, string> | undefined;
    readinessOffFlags?: Record<string, string> | undefined;
  },
  resource: string,
): boolean {
  const flag = component.readinessFlags?.[resource];
  const offFlag = component.readinessOffFlags?.[resource];
  return (
    (flag !== undefined && !featureEnabled(environment, flag)) ||
    (offFlag !== undefined && featureEnabled(environment, offFlag))
  );
}

export function valuesGatedOff(
  environment: Pick<Environment, "features">,
  component: { valuesFlags?: Record<string, string> | undefined },
  path: string,
): boolean {
  const flag = component.valuesFlags?.[path];
  return flag !== undefined && !featureEnabled(environment, flag);
}

export function enabledComponents(
  repository: Pick<Repository, "catalog" | "environment">,
): Component[] {
  return orderedComponents(repository.catalog).filter(
    (component) => !componentGatedOff(repository.environment, component),
  );
}

export const localImageReuseFlag = "local-image-reuse";

export const registryPruneFlag = "registry-tag-pruning";

export const revertKeepFlag = "registry-revert-keep";

export const autoscalingFlag = "autoscaling-defaults";

export const appSizingFlag = "app-sizing";

export const suborgTenancyFlag = "suborg-tenancy";

export const suborgNetworkPolicyFlag = "suborg-network-policy";

export const suborgIdentityRuleFlag = "suborg-identity-rule";

export const suborgDeliveryProjectFlag = "suborg-delivery-project";

export const suborgSecretStoreFlag = "suborg-secret-store";

export const suborgImagePolicyFlag = "suborg-image-policy";

export const organizationServiceApisFlag = "platform-organization-service-apis";

export const platformArgocdDeliveryFlag = "platform-argocd-delivery";

export const argocdCoreSyncWavesFlag = "argocd-core-sync-waves";

export const platformSyncWindowFlag = "platform-sync-window";

export const platformRecoveryHoldFlag = "platform-recovery-hold";

export const platformAlertKeepFlag = "platform-alert-keep";

export const platformRolloutRemoveFlag = "platform-rollout-remove";

export const releaseRecoveryArgocdRefusalFlag =
  "release-recovery-argocd-refusal";

export const driftListingMappingsFlag = "drift-listing-mappings";

export const k3dSecretsEncryptionFlag = "k3d-secrets-encryption";

export const localUpSkipWithoutIdentityFlag = "local-up-skip-without-identity";

export const platformHostnameOwnershipFlag = "platform-hostname-ownership";

export const registryByNameFlag = "registry-by-name";

export const inClusterCaFlag = "in-cluster-ca";

export const gatewayNamespaceMarksFlag = "gateway-namespace-marks";

export const registryTailnetForwardFlag = "registry-tailnet-forward";

export const imageCopyFlag = "image-copy";

export const platformPortalFlag = "platform-portal";

export const keychainSecretReadFlag = "keychain-secret-read";

export const secretsApiTestClientFlag = "secrets-api-test-client";

export const keycloakWaitFlag = "platform-keycloak-wait";

export const backstageStartupProbeFlag = "backstage-startup-probe";

export const keycloakRealmWaitFlag = "platform-keycloak-realm-wait";

export const flagServiceFlag = "flag-service";

export const apiserverReadyFlag = "platform-apiserver-ready";

export const goldenPathSigninAfterPortalFlag =
  "golden-path-signin-after-portal";

export function signinAwaitsPortal(
  environment: Pick<Environment, "features">,
): boolean {
  return (
    featureEnabled(environment, goldenPathSigninFlag) &&
    featureEnabled(environment, portalStagedInstallFlag) &&
    featureEnabled(environment, goldenPathSigninAfterPortalFlag)
  );
}

export const portalStagedInstallFlag = "portal-staged-install";

export function startsAfterDelivery(
  environment: Pick<Environment, "features">,
  component: Pick<Component, "startsAfterDelivery">,
): boolean {
  return (
    component.startsAfterDelivery === true &&
    featureEnabled(environment, portalStagedInstallFlag)
  );
}

export const platformSharedGatewayFlag = "platform-shared-gateway";

export const serviceListenerSetsFlag = "service-listener-sets";

export const suborgGatewayListenersFlag = "suborg-gateway-listeners";

export const externalGatewayFlag = "external-gateway";

export const externalGatewayLimitsFlag = "external-gateway-limits";

export const externalGatewaySuborgRoutesFlag = "external-gateway-suborg-routes";

export const externalGatewayStaticListenerFlag =
  "external-gateway-static-listener";

export const externalDnsFlag = "external-dns";

export const acmeDns01Flag = "acme-dns01";

export const acmeDns01TokenCheckFlag = "acme-dns01-token-check";

export const acmeIssuersFlag = "acme-issuers";

export const acmeOneCertificateFlag = "acme-one-certificate";

export const goldenPathTemplateAdmissionFlag = "golden-path-template-admission";

export const databaseRoutesFlag = "database-routes";

export const databaseRoleSplitFlag = "database-role-split";

export const databaseBackupsFlag = "database-backups";
export const applicationAdmissionDenyFlag = "application-admission-deny";
export const backupRequestHookFlag = "backup-request-hook";

export const openbaoRestoreLoginFlag = "openbao-restore-login";

export const openbaoSnapshotsFlag = "openbao-snapshots";

export const postgresqlServiceClassInstancesFlag =
  "postgresql-service-class-instances";

export const gatewayProxyDefaultsFlag = "gateway-proxy-defaults";

export const dataPathGuaranteedQosFlag = "data-path-guaranteed-qos";

export const otlpRouteFlag = "otlp-route";

export const goldenPathSafetyDefaultsFlag = "golden-path-safety-defaults";

export const goldenPathServiceIdentityFlag = "golden-path-service-identity";
export const goldenPathAppImagesFlag = "golden-path-app-images";
export const goldenPathDigestPrFlag = "golden-path-digest-pr";
export const goldenPathDatabasesFlag = "golden-path-databases";
export const workloadDefaultsAdmissionFlag = "workload-defaults-admission";

export const pvcOwnershipAdmissionFlag = "pvc-ownership-admission";

export const signinTestUserProofFlag = "signin-test-user-proof";

export const appDeliveryFlag = "app-delivery";

export const sealedSecretDeliveryFlag = "sealed-secret-delivery";

export const appImageGhcrPullFlag = "app-image-ghcr-pull";

export const migrationWaitsForReleaseFlag = "migration-waits-for-release";

export const appRouteExternalParentFlag = "app-route-external-parent";

export const appImageTrustFlag = "app-image-trust";

export const goldenPathSigninFlag = "golden-path-signin";
