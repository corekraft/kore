import { expect, expectTypeOf, test } from "vitest";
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
import { namedClients } from "./identity-named-clients.js";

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
  expect(config.namedClients).toBe(namedClients);
});

test("the barrel exports the database entry types, which have no runtime value, so a removed type fails the typecheck", () => {
  expectTypeOf<config.DatabaseEntry>().toHaveProperty("retentionPolicy");
  expectTypeOf<config.ServiceDatabases>().toHaveProperty("databases");
});

const entryPoints = [
  "PLACEHOLDER_RECIPIENT",
  "RunTimeFileError",
  "absolute",
  "acmeCertificateIssuer",
  "acmeDns01Values",
  "agentgatewayMeshEnrollmentFlag",
  "alertEmailErrors",
  "alertEmailHelmArgs",
  "alertForwardingHelmArgs",
  "apiserverReadyFlag",
  "appDeliveryFlag",
  "appImageGhcrPullFlag",
  "appImageTrustFlag",
  "applicationImageArgs",
  "appliedFlags",
  "approvedImageList",
  "auditEvidence",
  "autoscalingFlag",
  "backedUpDatabases",
  "backstageHostname",
  "backupCopyNamespace",
  "canaryClaim",
  "canaryDrillRecipient",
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
  "externalGatewaySuborgRoutesErrors",
  "externalGatewaySuborgRoutesFlag",
  "featureEnabled",
  "featureHelmArgs",
  "findRoot",
  "flagEntry",
  "flagManifestErrors",
  "foreignCertificateName",
  "foreignCertificateNames",
  "gatewayClassChangeFlag",
  "gatewayClassName",
  "gatewayEntryPort",
  "gatewayNamespaceMarksFlag",
  "gatewayRollbackOrderFlag",
  "goldenPathAppImagesFlag",
  "goldenPathDatabasesFlag",
  "goldenPathDigestPrFlag",
  "helmInstalledComponents",
  "imageCopyFlag",
  "imageListErrors",
  "ingressFlag",
  "internalDomain",
  "internalGateway",
  "isAgeRecipient",
  "isLocalProvider",
  "k3dSecretsEncryptionFlag",
  "keycloakHostname",
  "keycloakOperatorProbeHelmArgs",
  "keycloakRealmWaitFlag",
  "keycloakWaitFlag",
  "loadRepository",
  "loadRunTimeFile",
  "loadServiceRecords",
  "loadServiceRegistrations",
  "loadUnprotectedDatabases",
  "localCaConfigMap",
  "localImageReuseFlag",
  "localSigner",
  "managedCluster",
  "managedEmptyTargetCheckFlag",
  "memoryMiB",
  "migrationWaitsForReleaseFlag",
  "missingRunTimeValues",
  "namedClients",
  "neverRetires",
  "noMatchPolicy",
  "nodeBudget",
  "nodeCount",
  "notApplicableReason",
  "openbaoSnapshotsFlag",
  "orderedComponents",
  "organizationServiceApisFlag",
  "otlpByName",
  "otlpHostname",
  "patchableKinds",
  "platformAlertKeepFlag",
  "platformArgocdDeliveryFlag",
  "platformClaimErrors",
  "platformDnsOn",
  "platformDomainOrigin",
  "platformDomainVariable",
  "platformHelmArgs",
  "platformHostnameOwnershipFlag",
  "platformOwnedClaims",
  "platformOwnedDatabases",
  "platformPlan",
  "platformPortalFlag",
  "platformRecoveryHoldFlag",
  "platformRolloutRemoveFlag",
  "platformSyncWindowFlag",
  "policyPromotionErrors",
  "portalStagedInstallFlag",
  "probeAlertHelmArgs",
  "probeFields",
  "probeNames",
  "probeTargetHelmArgs",
  "prometheusPortalHelmArgs",
  "promoteConstraint",
  "providerCrdGroupErrors",
  "providerOwnsCrd",
  "readinessGatedOff",
  "recordOrganizationHostFlag",
  "recordPromotionEvidence",
  "refuseAlertRemoval",
  "registeredServiceHelmArgs",
  "registeredServiceOrganization",
  "registryByName",
  "registryConsumers",
  "registryHelmArgs",
  "registryHostname",
  "registryPlan",
  "registryPruneFlag",
  "registryTailnetForwardFlag",
  "releaseOwner",
  "releaseRecoveryArgocdRefusalFlag",
  "releaseVerifySubjects",
  "renderSkipsFlagOffFlag",
  "renderedCrdNames",
  "requiredFlags",
  "revertKeepFlag",
  "rollbackConstraint",
  "runTimeDomain",
  "runTimeDomainErrors",
  "runTimeFilePath",
  "runTimeNeededBy",
  "runTimeValue",
  "runTimeValues",
  "runTimeVariables",
  "sealedSecretDeliveryArgs",
  "serviceListenerSetsFlag",
  "serviceNamespace",
  "serviceRegistrationsDirectory",
  "serviceSloFieldFlag",
  "servicesDirectory",
  "sessionCookieViolations",
  "signinAwaitsPortal",
  "smtpSecretName",
  "smtpSecretNamespace",
  "startsAfterDelivery",
  "suborgDeliveryArgs",
  "suborgDeliveryProjectFlag",
  "suborgImagePolicyFlag",
  "suborgNames",
  "suborgTenancyFlag",
  "trustedAppSubjects",
  "trustedSigners",
  "validateRepository",
  "withBackstageAfterConfig",
];

test("the config barrel exposes exactly the entry points other domains use", () =>
  expect(Object.keys(config).sort()).toEqual(entryPoints));
