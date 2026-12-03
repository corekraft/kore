import {
  featureEnabled,
  imageCopyFlag,
  trustedSigners,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { loadRegistryCredential } from "./registry-auth.js";
import {
  ensureRegistryForward,
  tailnetForwardApplies,
  type RegistryDependencies,
} from "./registry.js";
import { loadRegistryCa } from "./registry-tls.js";
import {
  ghcrLogin,
  systemRootsFile,
  withCopyEnvironment,
} from "./image-copy-env.js";
import { releaseArtifacts } from "./image-copy-records.js";
import { copyAndVerify, type ImageCopyResult } from "./image-copy-run.js";

export type { ImageCopyResult } from "./image-copy-run.js";

export interface ImageCopyOptions {
  repository: Repository;
  runner: Runner;
  dependencies?: RegistryDependencies;
  ref?: string;
  platform?: NodeJS.Platform;
  systemRoots?: string;
}

export async function copyImages(
  options: ImageCopyOptions,
): Promise<ImageCopyResult> {
  const { repository, runner } = options;
  const platform = options.platform ?? process.platform;
  if (platform !== "linux") {
    throw new Error(
      `the image copy runs on Linux only (this host is ${platform}): run it from the controller, which is Linux`,
    );
  }
  const environment = repository.environment.name;
  if (!featureEnabled(repository.environment, imageCopyFlag)) {
    throw new Error(
      `the image copy is dark in ${environment}: flag ${imageCopyFlag} is off there. To fix: record the live-run outcome for the copy in ${environment}, then run harness flag activate ${imageCopyFlag} for ${environment} (#1661).`,
    );
  }
  if (!tailnetForwardApplies(repository)) {
    throw new Error(
      `the image copy reaches the ${environment} registry only through its tailnet forward (ADR 0143), which is off for ${environment}. To fix: record the live-run outcome for registry-tailnet-forward in ${environment}, then run harness flag activate registry-tailnet-forward for ${environment}.`,
    );
  }
  const signers = trustedSigners(repository);
  if (signers.length === 0) {
    throw new Error(
      `environment ${environment} trusts no image signer, so no copied digest could be verified. To fix: add a signer to the image policy's trusted subjects in infra/environments/${environment}/values/image-policy.yaml, then rerun the copy.`,
    );
  }

  await ensureRegistryForward(repository, runner, options.dependencies);
  const ca = await loadRegistryCa(repository, runner);
  const push = await loadRegistryCredential(repository, runner, "push");
  const ghcr = await ghcrLogin(runner);
  const artifacts = await releaseArtifacts(
    runner,
    repository,
    options.ref ?? "main",
  );

  return await withCopyEnvironment(
    { ghcr, push },
    ca,
    options.systemRoots ?? systemRootsFile,
    ({ env, caFile }) =>
      copyAndVerify({ runner, env, caFile, signers }, artifacts),
  );
}
