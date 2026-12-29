import {
  appDeliveryFlag,
  appImageGhcrPullFlag,
  goldenPathAppImagesFlag,
  isLocalProvider,
  type GoldenPathDeliveryValues,
  type Repository,
} from "../config/index.js";
import { readAppImageLock, type AppImageLock } from "../images/index.js";

export async function composeAppImageLock(
  repository: Repository,
): Promise<AppImageLock | undefined> {
  const { environment, root } = repository;
  if (environment.features?.[goldenPathAppImagesFlag] !== true) {
    return undefined;
  }
  if (!isLocalProvider(environment)) {
    throw new Error(
      `${goldenPathAppImagesFlag} is on in environment ${environment.name}, but it works only in a local environment. The managed branch does not exist yet. Turn ${goldenPathAppImagesFlag} off, then run the command again.`,
    );
  }
  const lock = await readAppImageLock(root, environment.name);
  if (lock === undefined) {
    process.stderr.write(
      `warning: ${goldenPathAppImagesFlag} is on, but environment ${environment.name} has no app image lock, so the delivery keeps the template images. Run kore images lock --environment ${environment.name} --service <service> --commit <commit> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>, then run the command again.\n`,
    );
  }
  return lock;
}

export function appImageValues(
  lock: AppImageLock | undefined,
): Pick<GoldenPathDeliveryValues, "appImages"> {
  if (lock === undefined || Object.keys(lock.services).length === 0) {
    return {};
  }
  const appImages: NonNullable<GoldenPathDeliveryValues["appImages"]> = {};
  for (const [service, entry] of Object.entries(lock.services)) {
    const { frontend, bff } = entry.components;
    appImages[service] = {
      ...(frontend === undefined
        ? {}
        : { frontend: `${frontend.repository}@${frontend.digest}` }),
      bff: `${bff.repository}@${bff.digest}`,
    };
  }
  return { appImages };
}

export function componentDeclarationValues(repository: Repository): {
  componentDeclarations?: true;
} {
  if (repository.environment.features?.[goldenPathAppImagesFlag] !== true) {
    return {};
  }
  return { componentDeclarations: true };
}

export function appImageGhcrPullValues(repository: Repository): {
  appImageGhcrPull?: true;
} {
  const { name, features } = repository.environment;
  if (features?.[appImageGhcrPullFlag] !== true) {
    return {};
  }
  if (features[appDeliveryFlag] !== true) {
    throw new Error(
      `${appImageGhcrPullFlag} is on in ${name} but ${appDeliveryFlag} is off, so no release file reaches the workload; turn ${appDeliveryFlag} on in the ${name} overlay, or turn ${appImageGhcrPullFlag} off`,
    );
  }
  return { appImageGhcrPull: true };
}
