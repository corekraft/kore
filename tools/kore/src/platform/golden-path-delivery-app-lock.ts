import { relative } from "node:path";
import {
  goldenPathAppImagesFlag,
  suborgImagePolicyFlag,
  type ApplicationImage,
  type Repository,
} from "../config/index.js";
import {
  readServiceSourceRepository,
  type AppImageLock,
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
  lock: AppImageLock | undefined,
): Promise<Repository> {
  if (!lockedImagesEnabled(repository) || lock === undefined) {
    return repository;
  }
  const environment = repository.environment.name;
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
      digests: [
        entry.components.frontend?.digest,
        entry.components.bff.digest,
      ].filter((digest): digest is string => digest !== undefined),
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
