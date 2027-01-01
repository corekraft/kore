export {
  loadLocalGatewayFlagsOff,
  withDriftListingMappingsOff,
  withGatewayFlagsOff,
} from "./gateway-flags-off.fixtures.js";
export {
  digest,
  gateOutput,
  healthyReadinessOutput,
  healthyRunner,
  lockedImage,
  passthroughRegistry,
  pushPassword,
  readPassword,
  releaseNotFound,
  releaseSigner,
  removeReleaseLocks,
  repositoryTrustingRelease,
  writeReleaseLock,
} from "./app-fixtures.js";
export type { Call } from "./app-fixtures.js";
export { fakeSigner, identitiesChecked } from "./app-image-signer.fixtures.js";
export {
  fakeRunner,
  fast,
  k3dRepository,
  list,
  ok,
  testHome,
  text,
  trustVolumeArgs,
} from "./k3d-cluster.fixtures.js";
export {
  gatedOffReleaseAbsent,
  healthyDaemonSetOutput,
  healthyWebhookOutput,
  withHealthyWebhooks,
} from "./webhook-fixtures.js";
export {
  loadManagedLocal,
  managedClusterSettings,
} from "./managed-local.fixtures.js";
export {
  CIPHERTEXT,
  FakeRunner,
  NOW,
  PLAINTEXT,
  RECIPIENT,
  exportOptions,
  useExportRepository,
} from "./data-export.fixtures.js";
export { registryCaPem, registryTlsSecret } from "./registry-tls-fixtures.js";
export { readyRows } from "./platform-readiness.fixtures.js";
export { localSetup } from "./local-profile.js";
export { checkSignIn } from "./signin-check.js";
export { checkSessionTokens } from "./signin-token-check.js";
export { checkBackstageDelivery } from "./backstage-delivery-check.js";
export type {
  SignInAssertion,
  SignInResult,
  SignInTarget,
} from "./signin-check.js";
export type { SignInPaths } from "./signin-program.js";
export {
  goldenPathSignInOrganization,
  goldenPathSignInTarget,
} from "./golden-path-signin-target.js";
export { chromiumProgram } from "./chromium-program.js";
export { pinnedBrowserImage, runHeadlessBrowser } from "./headless-browser.js";
export type { HeadlessBrowserRun } from "./headless-browser.js";
export { healthyClusterOutput } from "./platform-resilience.fixtures.js";
export { reconcileComponent } from "../platform/reconcile.js";
export { readinessFailure } from "../platform/readiness.js";
export { retryBudget } from "../platform/readiness-poll.js";
export { openApplicationAdmission } from "../platform/readiness-gate.js";
export { gatewayCheck, waitForGateway } from "../platform/readiness-gateway.js";
export { backupStatus } from "../platform/backup-status.js";
export { uninstallGatedRelease } from "../platform/gated-uninstall.js";
export {
  capacityStatus,
  parseCpu,
  parseMemory,
} from "../platform/capacity-status.js";
export { crdOwnershipStatus } from "../platform/crd-ownership-status.js";
export {
  admissionVerdict,
  deployedImage,
  ephemeralContainerVerdict,
  runningPodWithImage,
  scaleDeployment,
} from "../platform/admission-probe.js";
export {
  publishSignedCopy,
  publishUntrustedCopies,
} from "../platform/admission-probe-copies.js";
export {
  evaluateReadiness,
  readinessEvidenceName,
  readinessEvidenceObject,
} from "../platform/readiness-manifest.js";
export { withAbsoluteChart } from "../platform/helm.js";
export {
  nodePortService,
  runningK3d,
  runningK3dCluster,
} from "../platform/k3d-fixtures.js";
export { manifestImages } from "../config/manifest-images.js";
export {
  imageInventory,
  imageInventoryStatus,
} from "../platform/image-inventory.js";
export {
  grantProofGateAccess,
  proofGateAccess,
  revokeProofGateAccess,
} from "../platform/gate-proof-access.js";
export {
  activationLabel,
  admissionGateStatus,
  assertAdmissionGateOpen,
  closedAdmissionGate,
  ensureClosedAdmissionGate,
  openAdmissionGate,
  platformGeneration,
  readAdmissionGate,
} from "../platform/admission-gate.js";
export { gateCrdJson } from "../platform/admission-gate-support.js";
export {
  crashLoop,
  liveCniFailure,
  liveSandboxOom,
  oci,
  pod,
  reconcile,
  sandboxOom,
  Scenario,
  waiting,
} from "../platform/fail-fast.fixtures.js";
export type { FakeEvent } from "../platform/fail-fast.fixtures.js";
export { bootstrapControllers } from "../platform/bootstrap.js";
export { enrollPlatformNamespaces } from "../platform/enrollment.js";
export { applicationNamespaceManifest } from "../app/install.js";
export { managedNamespaces } from "../platform/gated-release.js";
export { currentGateParameters } from "../platform/admission-gate-support.js";
export { desiredFingerprint } from "../platform/fingerprint.js";
export { platformStatus } from "../platform/status.js";
export { platformRender } from "../platform/render.js";
export {
  IngressMeasurement,
  ingressRoutes,
} from "../platform/ingress-measurement.js";
export {
  FakeLoad,
  expectedStatus,
  fixture,
  metrics,
  ok as measurementOk,
  options,
  sampleResponses,
} from "../platform/ingress-measurement.fixtures.js";
export {
  helmEnv,
  helmTemplateArgs,
  helmUpgradeArgs,
} from "../platform/helm.js";
export { helmValuesInput } from "../platform/helm-values-input.js";
export { recoverUndeployedRelease } from "../platform/reconcile.js";
export type { ProbePatch } from "../platform/patches.js";
export { envOption } from "../platform/helm.js";
export { renderedImages, unapprovedImages } from "../images/rendered-images.js";
export {
  classifySmokeLogs,
  dockerRunArgs,
  smokeTargets,
} from "../platform/container-smoke.js";
export { renderChart, yamlDocuments } from "../platform/upstream.live.js";
export { rolloutProblems } from "../platform/rollout-feasibility.js";
export {
  goldenPathFeasibility,
  renderGoldenPathWorkload,
} from "../platform/golden-path-feasibility.live.js";
export { COMMANDS, isMutating } from "../cli/commands.js";
export { main } from "../cli/cli.js";
export { policyCommand } from "../cli/commands-policy.js";
export { parseArgs } from "../cli/flags.js";
export { createMutate } from "../cli/mutation.js";
export type { CommandContext } from "../cli/context.js";
export { unmirroredImages } from "../config/mirror.js";
export { loadBackupFacts } from "../config/overlay-files.js";
export {
  parsePrincipal,
  spiffeId,
  spiffePrincipal,
} from "../config/identity.js";
export { readinessFor } from "../config/readiness-fixtures.js";
export { sound, validationMessage } from "../config/validation.fixtures.js";
export type { ReadinessManifest } from "../config/types.js";
export {
  baseDigest as imageBaseDigest,
  digest as imageDigest,
  encodeBase64,
  entry as imageEntry,
  fakeRunner as imageFakeRunner,
  filesUnder,
  kubeContext,
  minifiedKubeconfig,
  secretRef,
  stubRegistry,
} from "../images/images.fixtures.js";
export { contextInputs } from "../images/local-image-context.js";
export { k3dImageImportArgs, loadLocalImage } from "../images/local-image.js";
export { requireK3d } from "../images/local-publish.js";
export {
  k3dImagePublishArgs,
  k3dRegistrySessionArgs,
} from "../images/local-image-args.js";
export {
  localSigningPublicNamespace,
  localSigningPublicSecret,
} from "../images/local-signer.js";
export { readForwardOwner } from "../images/registry-forward-owner.js";
export { forwardResponds } from "../images/registry.js";
export {
  FAKE_IDENTITY,
  FAKE_RECIPIENT,
  LOCAL_RECIPIENT,
  ctx,
  fakes,
  files,
  hasGnuTimeout,
  outside,
  run,
  useNightlySandbox,
} from "../runtime/nightly-script.fixtures.js";
export {
  PROBE_PODS,
  allowPolicy,
  clientPods,
  connectCommand,
  deleteNamespaceArgs,
  denyPolicy,
  pairNamespaces,
  parseConnection,
  probePods,
  throwawayNames,
  verdict,
} from "./network-policy-proof.js";
export type { Names, Pair, ProbeOptions } from "./network-policy-proof.js";
export { renderIdentityRule } from "./network-policy-identity.js";
export { pairEnforces } from "./network-policy-pair.js";
export type { Connection, PairObservation } from "./network-policy-pair.js";
export {
  activeJob,
  cluster,
  CONTEXT,
  freshnessMap,
  JOB,
  jobWith,
  NAMESPACE,
  NEW_TIME,
  noJobs,
  OLD_TIME,
  record,
  repository,
  started,
  timing,
} from "./backup-on-demand.fixtures.js";
export {
  CERT_END_DATE,
  CERT_NAMES,
  CERT_PEM,
  SECRET_FIXTURE_JSON,
  kubectlList,
  tlsSecret,
} from "./certificate-capture.fixtures.js";
export {
  completeEntries,
  snapshotOf,
  tarOf,
} from "../cluster/backup-openbao-snapshot.fixtures.js";
