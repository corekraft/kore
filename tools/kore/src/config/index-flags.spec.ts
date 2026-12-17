import { expect, test } from "vitest";
import * as config from "./index.js";

const flagEntryPoints = [
  "agentgatewayMeshEnrollmentFlag",
  "apiserverReadyFlag",
  "appDeliveryFlag",
  "appImageGhcrPullFlag",
  "appImageTrustFlag",
  "autoscalingFlag",
  "databaseBackupsFlag",
  "driftListingMappingsFlag",
  "externalGatewaySuborgRoutesFlag",
  "gatewayClassChangeFlag",
  "gatewayNamespaceMarksFlag",
  "gatewayRollbackOrderFlag",
  "goldenPathAppImagesFlag",
  "goldenPathDatabasesFlag",
  "goldenPathDigestPrFlag",
  "imageCopyFlag",
  "ingressFlag",
  "k3dSecretsEncryptionFlag",
  "keychainSecretReadFlag",
  "keycloakRealmWaitFlag",
  "keycloakWaitFlag",
  "localImageReuseFlag",
  "managedEmptyTargetCheckFlag",
  "migrationWaitsForReleaseFlag",
  "openbaoSnapshotsFlag",
  "organizationServiceApisFlag",
  "platformAlertKeepFlag",
  "platformArgocdDeliveryFlag",
  "platformPortalFlag",
  "platformRecoveryHoldFlag",
  "platformRolloutRemoveFlag",
  "platformSyncWindowFlag",
  "portalStagedInstallFlag",
  "recordOrganizationHostFlag",
  "registryPruneFlag",
  "registryTailnetForwardFlag",
  "releaseRecoveryArgocdRefusalFlag",
  "revertKeepFlag",
  "serviceListenerSetsFlag",
  "serviceSloFieldFlag",
  "suborgDeliveryProjectFlag",
  "suborgImagePolicyFlag",
  "suborgTenancyFlag",
];

test("the config barrel exposes exactly the flag entry points other domains use", () =>
  expect(
    Object.keys(config)
      .filter((name) => name.endsWith("Flag"))
      .sort(),
  ).toEqual(flagEntryPoints));
