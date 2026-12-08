import { expect, expectTypeOf, test, vi } from "vitest";
import * as config from "./index.js";
import { approvedImageList } from "./approved.js";
import {
  backedUpDatabases,
  platformOwnedDatabases,
} from "./database-backup.js";
import { checkCrdOwnership } from "./crd-ownership.js";
import { exists } from "./files.js";
import { databaseBackupsFlag, featureEnabled } from "./features.js";
import { platformOwnedClaims } from "./backup-claims.js";
import { findRoot, loadRepository } from "./config.js";
import { committedEnvironment, isLocalProvider } from "./provider.js";
import { managedCluster } from "./managed-cluster.js";
import { otlpByName, otlpHostname } from "./platform-domain.js";
import { patchableKinds } from "./patch-validation.js";
import { registryPlan } from "./registry-address.js";
import { trustedSigners } from "./image-trust.js";
import { evaluateAudit } from "./policy-promotion.js";
import { promoteConstraint } from "./policy-promotion-change.js";
import { validateRepository } from "./validate.js";

vi.mock("./alert-email.js", () => ({
  alertEmailHelmArgs: vi.fn(),
  smtpSecretName: "grafana-smtp",
  smtpSecretNamespace: "observability",
}));
vi.mock("./alert-forwarding.js", () => ({
  alertForwardingHelmArgs: vi.fn(),
}));
vi.mock("./dashboard-sidecar.js", () => ({
  dashboardSidecarHelmArgs: vi.fn(),
}));
vi.mock("./database-backup.js", () => ({
  backedUpDatabases: vi.fn(),
  platformOwnedDatabases: [],
}));
vi.mock("./keycloak-operator-probe.js", () => ({
  keycloakOperatorProbeHelmArgs: vi.fn(),
}));
vi.mock("./prometheus-memory.js", () => ({
  prometheusPortalHelmArgs: vi.fn(),
}));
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
  autoscalingFlag: "autoscaling-defaults",
  databaseBackupsFlag: "database-backups",
  componentGatedOff: vi.fn(),
  readinessGatedOff: vi.fn(),
  driftListingMappingsFlag: "drift-listing-mappings",
  enabledComponents: vi.fn(),
  featureEnabled: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassChangeFlag: "gateway-class-change-release",
  gatewayClassName: vi.fn(),
  gatewayRollbackOrderFlag: "gateway-rollback-order",
  goldenPathDatabasesFlag: "golden-path-databases",
  imageCopyFlag: "image-copy",
  ingressFlag: "ingress-agentgateway",
  keycloakRealmWaitFlag: "platform-keycloak-realm-wait",
  keycloakWaitFlag: "platform-keycloak-wait",
  localImageReuseFlag: "local-image-reuse",
  organizationServiceApisFlag: "platform-organization-service-apis",
  platformArgocdDeliveryFlag: "platform-argocd-delivery",
  platformDnsFlag: "platform-dns",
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
  "agentgatewayMeshEnrollmentFlag",
  "alertEmailHelmArgs",
  "alertForwardingHelmArgs",
  "apiserverReadyFlag",
  "appDeliveryFlag",
  "applicationImageArgs",
  "appliedFlags",
  "approvedImageList",
  "auditEvidence",
  "autoscalingFlag",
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
  "databaseBackupsFlag",
  "databaseRoutesDeliveryArgs",
  "driftListingMappingsFlag",
  "enabledComponents",
  "environmentRecipients",
  "evaluateAudit",
  "exemptionCheckMode",
  "exists",
  "expandVersions",
  "externalDnsComponent",
  "externalDnsSecretVersionArgs",
  "externalGatewayAcmeIssuersErrors",
  "featureEnabled",
  "featureHelmArgs",
  "findRoot",
  "flagEntry",
  "foreignCertificateName",
  "gatewayClassChangeFlag",
  "gatewayClassName",
  "gatewayEntryPort",
  "gatewayRollbackOrderFlag",
  "goldenPathDatabasesFlag",
  "helmInstalledComponents",
  "imageCopyFlag",
  "imageListErrors",
  "ingressFlag",
  "internalGateway",
  "isAgeRecipient",
  "isLocalProvider",
  "keycloakHostname",
  "keycloakOperatorProbeHelmArgs",
  "keycloakRealmWaitFlag",
  "keycloakWaitFlag",
  "loadRepository",
  "loadRunTimeFile",
  "loadServiceRegistrations",
  "localCaConfigMap",
  "localImageReuseFlag",
  "localSigner",
  "managedCluster",
  "memoryMiB",
  "missingRunTimeValues",
  "neverRetires",
  "noMatchPolicy",
  "nodeBudget",
  "nodeCount",
  "notApplicableReason",
  "orderedComponents",
  "organizationServiceApisFlag",
  "otlpByName",
  "otlpHostname",
  "patchableKinds",
  "platformArgocdDeliveryFlag",
  "platformClaimErrors",
  "platformDnsFlag",
  "platformDomainOrigin",
  "platformDomainVariable",
  "platformHelmArgs",
  "platformOwnedClaims",
  "platformOwnedDatabases",
  "platformPlan",
  "platformPortalFlag",
  "policyPromotionErrors",
  "portalStagedInstallFlag",
  "probeFields",
  "probeNames",
  "prometheusPortalHelmArgs",
  "promoteConstraint",
  "providerCrdGroupErrors",
  "providerOwnsCrd",
  "readinessGatedOff",
  "recordPromotionEvidence",
  "registeredServiceHelmArgs",
  "registryByName",
  "registryConsumers",
  "registryHelmArgs",
  "registryHostname",
  "registryPlan",
  "registryPruneFlag",
  "registryTailnetForwardFlag",
  "releaseOwner",
  "releaseRecoveryArgocdRefusalFlag",
  "renderedCrdNames",
  "requiredFlags",
  "revertKeepFlag",
  "rollbackConstraint",
  "runTimeDomain",
  "runTimeDomainErrors",
  "runTimeFilePath",
  "runTimeNeededBy",
  "runTimeValues",
  "serviceNamespace",
  "serviceRegistrationsDirectory",
  "servicesDirectory",
  "sessionCookieViolations",
  "signinAwaitsPortal",
  "smtpSecretName",
  "smtpSecretNamespace",
  "startsAfterDelivery",
  "suborgDeliveryArgs",
  "suborgDeliveryProjectFlag",
  "suborgNames",
  "trustedSigners",
  "validateRepository",
];

test("the config barrel exposes exactly the entry points other domains use", () => {
  expect(Object.keys(config).sort()).toEqual(entryPoints);
});

test("each entry point is the function its own unit defines, not a copy", () => {
  expect(config.isLocalProvider).toBe(isLocalProvider);
  expect(config.committedEnvironment).toBe(committedEnvironment);
  expect(config.loadRepository).toBe(loadRepository);
  expect(config.findRoot).toBe(findRoot);
  expect(config.checkCrdOwnership).toBe(checkCrdOwnership);
  expect(config.trustedSigners).toBe(trustedSigners);
  expect(config.promoteConstraint).toBe(promoteConstraint);
  expect(config.evaluateAudit).toBe(evaluateAudit);
  expect(config.registryPlan).toBe(registryPlan);
  expect(config.patchableKinds).toBe(patchableKinds);
  expect(config.otlpByName).toBe(otlpByName);
  expect(config.otlpHostname).toBe(otlpHostname);
  expect(config.approvedImageList).toBe(approvedImageList);
  expect(config.featureEnabled).toBe(featureEnabled);
  expect(config.managedCluster).toBe(managedCluster);
  expect(config.validateRepository).toBe(validateRepository);
  expect(config.exists).toBe(exists);
  expect(config.backedUpDatabases).toBe(backedUpDatabases);
  expect(config.platformOwnedDatabases).toBe(platformOwnedDatabases);
  expect(config.platformOwnedClaims).toBe(platformOwnedClaims);
  expect(config.databaseBackupsFlag).toBe(databaseBackupsFlag);
});

test("the barrel exports the database entry types, which have no runtime value, so a removed type fails the typecheck", () => {
  expectTypeOf<config.DatabaseEntry>().toHaveProperty("retentionPolicy");
  expectTypeOf<config.ServiceDatabases>().toHaveProperty("databases");
});
