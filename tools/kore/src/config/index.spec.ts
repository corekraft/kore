import { expect, expectTypeOf, test, vi } from "vitest";
import * as config from "./index.js";
import { barrelEntryPoints } from "./barrel-entry-points.js";

vi.mock("./alert-email.js", () => ({
  alertEmailHelmArgs: vi.fn(),
  refuseAlertRemoval: vi.fn(),
  smtpSecretName: "grafana-smtp",
  smtpSecretNamespace: "observability",
}));
vi.mock("./alert-forwarding.js", () => ({ alertForwardingHelmArgs: vi.fn() }));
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

test("the config barrel exposes exactly the entry points other domains use", () =>
  expect(Object.keys(config).sort()).toEqual(barrelEntryPoints));

test("the barrel exports the database entry types, which have no runtime value, so a removed type fails the typecheck", () => {
  expectTypeOf<config.DatabaseEntry>().toHaveProperty("retentionPolicy");
  expectTypeOf<config.ServiceDatabases>().toHaveProperty("databases");
});
