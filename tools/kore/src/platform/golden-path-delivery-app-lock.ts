import { relative } from "node:path";
import {
  goldenPathAppImagesFlag,
  suborgImagePolicyFlag,
  type ApplicationImage,
  type Repository,
} from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
} from "../images/index.js";
import { mergeApplicationImages } from "./golden-path-delivery-app-policy.js";

function lockedImagesEnabled(repository: Repository): boolean {
  const features = repository.environment.features;
  return (
    features?.[goldenPathAppImagesFlag] === true &&
    features?.[suborgImagePolicyFlag] === true
  );
}

export async function withLockedApplicationImages(
  repository: Repository,
): Promise<Repository> {
  if (!lockedImagesEnabled(repository)) {
    return repository;
  }
  const environment = repository.environment.name;
  const lock = await readAppImageLock(repository.root, environment);
  if (lock === undefined) {
    return repository;
  }
  const locked: ApplicationImage[] = [];
  for (const [service, entry] of Object.entries(lock.services)) {
    const source = await readServiceSourceRepository(
      repository.root,
      environment,
      service,
    );
    locked.push({
      service,
      file: relative(repository.root, source.file),
      repository: source.repository,
      digests: [entry.components.frontend.digest, entry.components.bff.digest],
    });
  }
  return {
    ...repository,
    applicationImages: mergeApplicationImages(
      repository.applicationImages ?? [],
      locked,
    ),
  };
}
