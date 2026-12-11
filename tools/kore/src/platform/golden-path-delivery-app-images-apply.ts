import {
  appImageTrustFlag,
  goldenPathAppImagesFlag,
  trustedAppSubjects,
  type GoldenPathDeliveryValues,
  type Repository,
} from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
  verifyAppImageService,
  type AppImageLock,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { appImageValues } from "./golden-path-delivery-app-references.js";

type AppImages = NonNullable<GoldenPathDeliveryValues["appImages"]>;

export async function applyGoldenPathAppImages(
  repository: Repository,
  runner: Runner,
): Promise<Repository> {
  const features = repository.environment.features;
  if (features?.[goldenPathAppImagesFlag] !== true) {
    return repository;
  }
  const environment = repository.environment.name;
  const lock = await readAppImageLock(repository.root, environment);
  if (lock === undefined) {
    process.stderr.write(
      `warning: ${goldenPathAppImagesFlag} is on, but environment ${environment} has no app image lock, so the delivery keeps the template images. Run kore images lock --environment ${environment} --service <service> --commit <commit> --frontend sha256:<hex> --bff sha256:<hex>, then run the command again.\n`,
    );
    return withAppImages(repository, undefined);
  }
  const services = Object.entries(lock.services);
  if (services.length > 0 && features?.[appImageTrustFlag] !== true) {
    throw new Error(
      `environment ${environment} has locked app images, but ${appImageTrustFlag} is off, so they cannot be checked. To fix: turn ${appImageTrustFlag} on, or turn ${goldenPathAppImagesFlag} off, then run the command again.`,
    );
  }
  const subjects = trustedAppSubjects(repository);
  const verified: AppImageLock["services"] = {};
  for (const [service, entry] of services) {
    const source = await readServiceSourceRepository(
      repository.root,
      environment,
      service,
    );
    const verdict = await verifyAppImageService(
      runner,
      service,
      entry,
      source.repository,
      subjects,
    );
    if (verdict === "ready") {
      verified[service] = entry;
    } else {
      process.stderr.write(
        `warning: app image service ${service} is absent from its registry, so the delivery keeps the template image for it. To fix: publish the service from its platform workflow, run kore images lock --environment ${environment} --service ${service} --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> with the new commit and digests, then run the command again.\n`,
      );
    }
  }
  return withAppImages(
    repository,
    appImageValues({ version: 1, services: verified }).appImages,
  );
}

function withAppImages(
  repository: Repository,
  appImages: AppImages | undefined,
): Repository {
  const { goldenPathDelivery } = repository;
  if (goldenPathDelivery === undefined) {
    return repository;
  }
  const delivery: GoldenPathDeliveryValues = { ...goldenPathDelivery };
  if (appImages === undefined || Object.keys(appImages).length === 0) {
    delete delivery.appImages;
  } else {
    delivery.appImages = appImages;
  }
  return { ...repository, goldenPathDelivery: delivery };
}
