import { expect, test, vi } from "vitest";
import * as images from "./index.js";
import * as imageLock from "./image-lock.js";
import * as platformImageLock from "./platform-image-lock.js";
import * as managedLock from "./managed-lock.js";
import * as renderedImages from "./rendered-images.js";
import * as localImage from "./local-image.js";
import * as localImageArgs from "./local-image-args.js";
import * as imagePrune from "./image-prune.js";
import * as registryPruneRun from "./registry-prune-run.js";
import * as registryPruneError from "./registry-prune-error.js";
import * as registry from "./registry.js";
import * as registryName from "./registry-name.js";
import * as localSigner from "./local-signer.js";
import * as registryService from "./registry-service.js";
import * as chartCredential from "./chart-credential.js";
import * as registryAuth from "./registry-auth.js";
import * as argocdRegistryTrust from "./argocd-registry-trust.js";
import * as registryTls from "./registry-tls.js";
import * as k3dRegistryTrust from "./k3d-registry-trust.js";
import * as registryClient from "./registry-client.js";
import * as registryCopy from "./registry-copy.js";
import * as localPublish from "./local-publish.js";
import * as registryRotation from "./registry-rotation.js";
import * as registryPullSecretApply from "./registry-pull-secret.js";
import * as releaseImage from "./release-image.js";
import * as imageCopy from "./image-copy.js";
import * as imageCopyPlan from "./image-copy-plan.js";
import * as appImageLock from "./app-image-lock.js";
import * as appImageReferenceModule from "./app-image-reference.js";
import * as appImageVerify from "./app-image-verify.js";
import * as releaseVerify from "./release-verify.js";
import * as appImageComponents from "./app-image-components.js";
import * as serviceSourceRepository from "./service-source-repository.js";
import * as appImageLocking from "./app-image-locking.js";
import * as appImageCopy from "./app-image-copy.js";

vi.mock("./image-lock.js");
vi.mock("./platform-image-lock.js");
vi.mock("./managed-lock.js");
vi.mock("./rendered-images.js");
vi.mock("./local-image.js");
vi.mock("./local-image-args.js");
vi.mock("./image-prune.js");
vi.mock("./registry-prune-run.js");
vi.mock("./registry.js");
vi.mock("./registry-name.js");
vi.mock("./local-signer.js");
vi.mock("./registry-service.js");
vi.mock("./chart-credential.js");
vi.mock("./registry-auth.js");
vi.mock("./registry-tls.js");
vi.mock("./argocd-registry-trust.js");
vi.mock("./k3d-registry-trust.js");
vi.mock("./registry-client.js");
vi.mock("./registry-copy.js");
vi.mock("./local-publish.js");
vi.mock("./registry-rotation.js");
vi.mock("./registry-pull-secret.js");
vi.mock("./release-image.js");
vi.mock("./image-copy.js");
vi.mock("./app-image-lock.js");
vi.mock("./app-image-reference.js");
vi.mock("./app-image-verify.js");
vi.mock("./release-verify.js");
vi.mock("./service-source-repository.js");
vi.mock("./app-image-locking.js");
vi.mock("./app-image-copy.js");

test("the images barrel exposes exactly the public surface, each name from the module that owns it", () => {
  const owners: Record<string, unknown> = {
    imageForApplication: imageLock.imageForApplication,
    loadImageLock: imageLock.loadImageLock,
    platformImageLockErrors: platformImageLock.platformImageLockErrors,
    managedLockErrors: managedLock.managedLockErrors,
    renderedImages: renderedImages.renderedImages,
    unapprovedImages: renderedImages.unapprovedImages,
    buildAndSignLocalImage: localImage.buildAndSignLocalImage,
    localSignArgs: localImage.localSignArgs,
    imageDigestFromRegistryHead: localImageArgs.imageDigestFromRegistryHead,
    localDockerBuildArgs: localImageArgs.localDockerBuildArgs,
    pruneStaleImageTags: imagePrune.pruneStaleImageTags,
    pruneRegistryTagsInCluster: registryPruneRun.pruneRegistryTagsInCluster,
    RegistryPruneError: registryPruneError.RegistryPruneError,
    localRegistryReference: registry.localRegistryReference,
    stopRegistryForward: registry.stopRegistryForward,
    reachedThroughForward: registry.reachedThroughForward,
    tailnetForwardApplies: registry.tailnetForwardApplies,
    registryNameProblem: registryName.registryNameProblem,
    hostRegistryAddress: registryName.hostRegistryAddress,
    ensureLocalSigningPublicKey: localSigner.ensureLocalSigningPublicKey,
    swapLocalSigningKey: localSigner.swapLocalSigningKey,
    withLocalSigner: localSigner.withLocalSigner,
    applyChartCredential: chartCredential.applyChartCredential,
    verifiedRegistryAddress: registryService.verifiedRegistryAddress,
    ensureRegistryAuth: registryAuth.ensureRegistryAuth,
    koreManagesRegistryAuth: registryAuth.koreManagesRegistryAuth,
    loadRegistryCredential: registryAuth.loadRegistryCredential,
    registryAddress: registryAuth.registryAddress,
    registryPullSecret: registryAuth.registryPullSecret,
    registryPullSecretName: registryAuth.registryPullSecretName,
    withSecretsRedacted: registryAuth.withSecretsRedacted,
    ensureRegistryTrust: registryTls.ensureRegistryTrust,
    ensureArgocdRegistryTrust: argocdRegistryTrust.ensureArgocdRegistryTrust,
    loadRegistryCa: registryTls.loadRegistryCa,
    registryTrustProblem: registryTls.registryTrustProblem,
    k3dTrustDirectory: k3dRegistryTrust.k3dTrustDirectory,
    k3dTrustVolumeArgs: k3dRegistryTrust.k3dTrustVolumeArgs,
    writeK3dRegistriesConfig: k3dRegistryTrust.writeK3dRegistriesConfig,
    withRegistryClient: registryClient.withRegistryClient,
    copyAndVerifyCandidate: registryCopy.copyAndVerifyCandidate,
    publishedDigest: localPublish.publishedDigest,
    publishImageCopy: localPublish.publishImageCopy,
    withPublishSession: localPublish.withPublishSession,
    rotateRegistryCredentials: registryRotation.rotateRegistryCredentials,
    applyRegistryPullSecret: registryPullSecretApply.applyRegistryPullSecret,
    assertReleaseAutomationImage: releaseImage.assertReleaseAutomationImage,
    isReleaseAutomationSigner: releaseImage.isReleaseAutomationSigner,
    forwardAddress: registryName.forwardAddress,
    copyImages: imageCopy.copyImages,
    ghcrOrganization: imageCopyPlan.ghcrOrganization,
    readAppImageLock: appImageLock.readAppImageLock,
    writeAppImageService: appImageLock.writeAppImageService,
    removeAppImageLock: appImageLock.removeAppImageLock,
    appImageComponentNames: appImageLock.appImageComponentNames,
    appImageReference: appImageReferenceModule.appImageReference,
    verifyAppImageService: appImageVerify.verifyAppImageService,
    verifyRelease: releaseVerify.verifyRelease,
    readServiceSourceRepository:
      serviceSourceRepository.readServiceSourceRepository,
    componentRefusal: appImageComponents.componentRefusal,
    lockAppImage: appImageLocking.lockAppImage,
    copyAppImageService: appImageCopy.copyAppImageService,
  };

  expect(Object.keys(images).sort()).toEqual(Object.keys(owners).sort());
  for (const [name, owner] of Object.entries(owners)) {
    expect((images as Record<string, unknown>)[name]).toBe(owner);
  }
});
