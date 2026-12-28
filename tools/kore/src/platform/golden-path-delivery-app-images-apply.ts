import {
  appImageTrustFlag,
  goldenPathAppImagesFlag,
  trustedAppSubjects,
  type GoldenPathDeliveryValues,
  type Repository,
} from "../config/index.js";
import {
  componentRefusal,
  readAppImageLock,
  readServiceSourceRepository,
  verifyAppImageService,
  type AppImageLock,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";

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
      `warning: ${goldenPathAppImagesFlag} is on, but environment ${environment} has no app image lock, so the delivery keeps the template images. Run kore images lock --environment ${environment} --service <service> --commit <commit> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>, then run the command again.\n`,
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
    const verdict = await verdictOf(
      repository,
      runner,
      subjects,
      service,
      entry,
    );
    if (verdict === "ready") {
      if (entry.components.frontend === undefined) {
        process.stderr.write(
          `warning: app image service ${service} has no frontend image in its lock, so the delivery keeps the template images for it. The delivery of a service with only a bff image is not built yet.\n`,
        );
        continue;
      }
      verified[service] = entry;
    } else {
      process.stderr.write(absentWarning(environment, service, entry));
    }
  }
  const appImages = lockedAppImages(verified);
  return withAppImages(
    repository,
    Object.keys(appImages).length === 0 ? undefined : appImages,
  );
}

async function verdictOf(
  repository: Repository,
  runner: Runner,
  subjects: string[],
  service: string,
  entry: AppImageLock["services"][string],
): Promise<"ready" | "absent"> {
  const source = await readServiceSourceRepository(
    repository.root,
    repository.environment.name,
    service,
  );
  const refusal = componentRefusal(service, source, entry);
  if (refusal !== undefined) {
    throw new Error(refusal);
  }
  return verifyAppImageService(
    runner,
    service,
    entry,
    source.signingRepository,
    subjects,
  );
}

function absentWarning(
  environment: string,
  service: string,
  entry: AppImageLock["services"][string],
): string {
  const frontendFlag =
    entry.components.frontend === undefined ? "" : " --frontend sha256:<hex>";
  return `warning: app image service ${service} is absent from its registry, so the delivery keeps the template image for it. To fix: publish the service from its platform workflow, run kore images lock --environment ${environment} --service ${service} --commit <40 hex>${frontendFlag} --bff sha256:<hex> --source <folder> with the new commit and digests, then run the command again.\n`;
}

function lockedAppImages(
  verified: AppImageLock["services"],
): Record<string, { frontend: string; bff: string }> {
  const images: Array<[string, { frontend: string; bff: string }]> = [];
  for (const [service, entry] of Object.entries(verified)) {
    const { frontend, bff } = entry.components;
    if (frontend !== undefined) {
      images.push([
        service,
        {
          frontend: `${frontend.repository}@${frontend.digest}`,
          bff: `${bff.repository}@${bff.digest}`,
        },
      ]);
    }
  }
  return Object.fromEntries(images);
}

function withAppImages(
  repository: Repository,
  appImages: GoldenPathDeliveryValues["appImages"],
): Repository {
  if (repository.goldenPathDelivery === undefined) {
    return repository;
  }
  const { appImages: _previous, ...rest } = repository.goldenPathDelivery;
  return {
    ...repository,
    goldenPathDelivery: appImages === undefined ? rest : { ...rest, appImages },
  };
}
