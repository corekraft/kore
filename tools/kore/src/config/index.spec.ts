import { expect, expectTypeOf, test, vi } from "vitest";
import { dashboardSidecarModule, prometheusModule } from "./index-support.js";
import * as config from "./index.js";

vi.mock("./alert-email.js", () => ({
  alertEmailHelmArgs: vi.fn(),
  refuseAlertRemoval: vi.fn(),
  smtpSecretName: "grafana-smtp",
  smtpSecretNamespace: "observability",
}));
vi.mock("./alert-forwarding.js", () => ({ alertForwardingHelmArgs: vi.fn() }));
vi.mock("./dashboard-sidecar.js", () => dashboardSidecarModule);
vi.mock("./database-backup.js", () => ({
  backedUpDatabases: vi.fn(),
  platformOwnedDatabases: [],
}));
vi.mock("./keycloak-operator-probe.js", () => ({
  keycloakOperatorProbeHelmArgs: vi.fn(),
}));
vi.mock("./prometheus-memory.js", () => prometheusModule);
vi.mock("./approved.js", () => ({
  approvedImageList: vi.fn(),
  imageListErrors: vi.fn(),
}));
vi.mock("./chart-delivery.js", () => ({
  chartDeliveryValues: vi.fn(),
  chartRepositoryUrls: vi.fn(),
}));
vi.mock("./config.js", () => ({
  absolute: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
  expandVersions: vi.fn(),
  findRoot: vi.fn(),
  loadRepository: vi.fn(),
  orderedComponents: vi.fn(),
}));
vi.mock("./crd-ownership.js", () => ({
  checkCrdOwnership: vi.fn(),
  crdGroupErrors: vi.fn(),
  crdNameFormatErrors: vi.fn(),
  crdOwners: vi.fn(),
  providerCrdGroupErrors: vi.fn(),
  providerOwnsCrd: vi.fn(),
  renderedCrdNames: vi.fn(),
}));
vi.mock("./features.js", () => ({
  agentgatewayMeshEnrollmentFlag: "agentgateway-mesh-enrollment",
  apiserverReadyFlag: "platform-apiserver-ready",
  appImageTrustFlag: "app-image-trust",
  autoscalingFlag: "autoscaling-defaults",
  databaseBackupsFlag: "database-backups",
  componentGatedOff: vi.fn(),
  readinessGatedOff: vi.fn(),
  driftListingMappingsFlag: "drift-listing-mappings",
  k3dSecretsEncryptionFlag: "k3d-secrets-encryption",
  enabledComponents: vi.fn(),
  featureEnabled: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassChangeFlag: "gateway-class-change-release",
  gatewayClassName: vi.fn(),
  gatewayNamespaceMarksFlag: "gateway-namespace-marks",
  gatewayRollbackOrderFlag: "gateway-rollback-order",
  goldenPathAppImagesFlag: "golden-path-app-images",
  goldenPathDatabasesFlag: "golden-path-databases",
  imageCopyFlag: "image-copy",
  ingressFlag: "ingress-agentgateway",
  keycloakRealmWaitFlag: "platform-keycloak-realm-wait",
  keycloakWaitFlag: "platform-keycloak-wait",
  localImageReuseFlag: "local-image-reuse",
  organizationServiceApisFlag: "platform-organization-service-apis",
  platformArgocdDeliveryFlag: "platform-argocd-delivery",
  platformDnsOn: () => true,
  platformPortalFlag: "platform-portal",
  registryPruneFlag: "registry-tag-pruning",
  revertKeepFlag: "registry-revert-keep",
}));
vi.mock("./ownership.js", () => ({
  helmInstalledComponents: vi.fn(),
  releaseOwner: vi.fn(),
}));
vi.mock("./files.js", () => ({ exists: vi.fn() }));
vi.mock("./image-trust.js", () => ({
  localSigner: "local-kore-key",
  noMatchPolicy: vi.fn(),
  trustedAppSubjects: vi.fn(),
  trustedSigners: vi.fn(),
}));
vi.mock("./managed-cluster.js", () => ({ managedCluster: vi.fn() }));
vi.mock("./patch-validation.js", () => ({
  patchableKinds: vi.fn(),
  probeFields: vi.fn(),
  probeNames: vi.fn(),
}));
vi.mock("./policy-promotion.js", () => ({
  auditEvidence: vi.fn(),
  evaluateAudit: vi.fn(),
  policyPromotionErrors: vi.fn(),
}));
vi.mock("./policy-promotion-change.js", () => ({
  promoteConstraint: vi.fn(),
  recordPromotionEvidence: vi.fn(),
  rollbackConstraint: vi.fn(),
}));
vi.mock("./provider.js", () => ({
  committedEnvironment: vi.fn(),
  isLocalProvider: vi.fn(),
}));
vi.mock("./registry-address.js", () => ({
  registryConsumers: [],
  registryHelmArgs: vi.fn(),
  registryPlan: vi.fn(),
}));
vi.mock("./registry-name.js", () => ({
  registryByName: vi.fn(),
  registryHostname: vi.fn(),
}));
vi.mock("./validate.js", () => ({ validateRepository: vi.fn() }));

const entryPoints = [
  "PLACEHOLDER_RECIPIENT",
  "RunTimeFileError",
  "absolute",
  "acmeCertificateIssuer",
  "acmeDns01Values",
  "alertEmailErrors",
  "alertEmailHelmArgs",
  "alertForwardingHelmArgs",
  "applicationImageArgs",
  "appliedFlags",
  "approvedImageList",
  "auditEvidence",
  "backedUpDatabases",
  "backstageHostname",
  "backupCopyNamespace",
  "chartDeliveryValues",
  "chartRepositoryUrls",
  "checkAppRecords",
  "checkCrdOwnership",
  "checkCrossFileRules",
  "checkOrganizationRecords",
  "committedEnvironment",
  "committedFraction",
  "componentGatedOff",
  "componentValues",
  "componentVersion",
  "configDeliveryRelease",
  "cpuMillis",
  "crdGroupErrors",
  "crdNameFormatErrors",
  "crdOwners",
  "dashboardSidecarHelmArgs",
  "databaseBackupsDeliveryArgs",
  "databaseRoutesDeliveryArgs",
  "enabledComponents",
  "environmentRecipients",
  "evaluateAudit",
  "exemptionCheckMode",
  "exists",
  "expandVersions",
  "externalDnsComponent",
  "externalDnsSecretVersionArgs",
  "externalGatewayAcmeIssuersErrors",
  "externalGatewaySuborgRoutesErrors",
  "featureEnabled",
  "featureHelmArgs",
  "findRoot",
  "flagEntry",
  "flagManifestErrors",
  "foreignCertificateName",
  "foreignCertificateNames",
  "gatewayClassName",
  "gatewayEntryPort",
  "helmInstalledComponents",
  "imageListErrors",
  "internalDomain",
  "internalGateway",
  "isAgeRecipient",
  "isLocalProvider",
  "keycloakHostname",
  "keycloakOperatorProbeHelmArgs",
  "loadRepository",
  "loadRunTimeFile",
  "loadServiceRecords",
  "loadServiceRegistrations",
  "localCaConfigMap",
  "localSigner",
  "managedCluster",
  "managedEmptyTargetCheckFlag",
  "memoryMiB",
  "missingRunTimeValues",
  "neverRetires",
  "noMatchPolicy",
  "nodeBudget",
  "nodeCount",
  "notApplicableReason",
  "orderedComponents",
  "otlpByName",
  "otlpHostname",
  "patchableKinds",
  "platformClaimErrors",
  "platformDnsOn",
  "platformDomainOrigin",
  "platformDomainVariable",
  "platformHelmArgs",
  "platformOwnedClaims",
  "platformOwnedDatabases",
  "platformPlan",
  "policyPromotionErrors",
  "probeAlertHelmArgs",
  "probeFields",
  "probeNames",
  "probeTargetHelmArgs",
  "prometheusPortalHelmArgs",
  "promoteConstraint",
  "providerCrdGroupErrors",
  "providerOwnsCrd",
  "readinessGatedOff",
  "recordPromotionEvidence",
  "refuseAlertRemoval",
  "registeredServiceHelmArgs",
  "registeredServiceOrganization",
  "registryByName",
  "registryConsumers",
  "registryHelmArgs",
  "registryHostname",
  "registryPlan",
  "releaseOwner",
  "releaseVerifySubjects",
  "renderedCrdNames",
  "requiredFlags",
  "rollbackConstraint",
  "runTimeDomain",
  "runTimeDomainErrors",
  "runTimeFilePath",
  "runTimeNeededBy",
  "runTimeValue",
  "runTimeValues",
  "runTimeVariables",
  "sealedSecretDeliveryArgs",
  "serviceNamespace",
  "serviceRegistrationsDirectory",
  "servicesDirectory",
  "sessionCookieViolations",
  "signinAwaitsPortal",
  "smtpSecretName",
  "smtpSecretNamespace",
  "startsAfterDelivery",
  "suborgDeliveryArgs",
  "suborgNames",
  "trustedAppSubjects",
  "trustedSigners",
  "validateRepository",
  "withBackstageAfterConfig",
];

test("the config barrel exposes exactly the entry points other domains use", () =>
  expect(
    Object.keys(config)
      .filter((name) => !name.endsWith("Flag"))
      .sort(),
  ).toEqual(entryPoints));

test("the barrel exports the database entry types, which have no runtime value, so a removed type fails the typecheck", () => {
  expectTypeOf<config.DatabaseEntry>().toHaveProperty("retentionPolicy");
  expectTypeOf<config.ServiceDatabases>().toHaveProperty("databases");
});
