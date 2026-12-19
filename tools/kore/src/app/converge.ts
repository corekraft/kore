import { featureEnabled, type Repository } from "../config/index.js";
import type { LockedImage } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { attachmentFlag, attachmentGate } from "../kore-api/index.js";
import {
  activateNamespace,
  bindCrossplaneSecrets,
  enrollNamespace,
  installResources,
  installWorkload,
  resolveCharts,
} from "./install.js";
import { cleanupInterruptedReleases } from "./cleanup.js";
import {
  assertAppAdmissible,
  waitForResources,
  waitForRoutes,
  waitForSecretSource,
  waitForRollouts,
} from "./readiness.js";
import { verifyImage } from "./verify.js";

export interface AppUpOptions {
  publicKey?: string;
  routeTimeout?: string;
}

export async function converge(
  repository: Repository,
  runner: Runner,
  name: string,
  image: LockedImage,
  options: AppUpOptions,
): Promise<void> {
  if (featureEnabled(repository.environment, attachmentFlag)) {
    await attachmentGate(
      repository.root,
      name,
      repository.environment,
      runner,
      image,
    );
  }
  const generation = await assertAppAdmissible(repository, runner);
  await verifyImage(repository, runner, image, options.publicKey);
  const charts = await resolveCharts(repository, name);
  await enrollNamespace(repository, runner, name);
  await activateNamespace(repository, runner, name, generation);
  await bindCrossplaneSecrets(repository, runner, name);
  await cleanupInterruptedReleases(repository, runner, name);
  await installResources(repository, runner, name, charts);
  await waitForResources(repository, runner, name);
  const secretVersion = await waitForSecretSource(repository, runner, name);
  await installWorkload(repository, runner, name, charts, {
    image,
    ...(secretVersion ? { secretVersion } : {}),
  });
  await waitForRollouts(repository, runner, name);
  await waitForRoutes(repository, runner, name, options.routeTimeout);
}
