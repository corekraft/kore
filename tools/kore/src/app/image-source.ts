import { access } from "node:fs/promises";
import { join, relative } from "node:path";
import { environmentStatePath } from "../runtime/index.js";
import { isLocalProvider, type Repository } from "../config/index.js";
import {
  assertReleaseAutomationImage,
  imageForApplication,
  loadImageLock,
  type LockedImage,
} from "../images/index.js";

export const localSigner = "local-kore-key";

function assertLocalBuild(
  repository: Repository,
  image: LockedImage,
  publicKey: string | undefined,
): void {
  if (
    image.signer !== localSigner ||
    !isLocalProvider(repository.environment) ||
    !publicKey
  ) {
    throw new Error(
      `a source-built image is accepted only on a local k3d environment, signed by ${localSigner}, from kore local up; got signer ${image.signer} on provider ${repository.environment.provider}. Deploy release images with kore app up --image-lock <release lock>`,
    );
  }
}

export async function resolveImage(
  repository: Repository,
  name: string,
  imageOverride: LockedImage | undefined,
  publicKeyOverride: string | undefined,
  lockPath?: string,
): Promise<LockedImage> {
  if (imageOverride) {
    assertLocalBuild(repository, imageOverride, publicKeyOverride);
    return imageOverride;
  }
  const image = imageForApplication(
    await loadImageLock(repository.root, lockPath),
    name,
  );
  assertReleaseAutomationImage(name, image);
  return image;
}

const localLockPath = (repository: Repository) =>
  relative(
    repository.root,
    environmentStatePath(
      repository.root,
      repository.environment.name,
      "local-images.lock.json",
    ),
  );

export async function lockedImageForStatus(
  repository: Repository,
  name: string,
): Promise<LockedImage> {
  let path: string | undefined;
  if (isLocalProvider(repository.environment)) {
    try {
      const candidate = localLockPath(repository);
      await access(join(repository.root, candidate));
      path = candidate;
    } catch {}
  }
  return imageForApplication(await loadImageLock(repository.root, path), name);
}
