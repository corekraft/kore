import {
  enabledComponents,
  startsAfterDelivery,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { reconcileConfiguration, type ReconcileOptions } from "./reconcile.js";
import { prepareConfigurationRelease } from "./release-prerequisites.js";

const installedBeforeItsCaExists = "kore-canary-prober";

export async function reconcileStagedConfigurations(
  repository: Repository,
  runner: Runner,
  options: ReconcileOptions = {},
): Promise<void> {
  for (const component of enabledComponents(repository)) {
    if (component.name === installedBeforeItsCaExists) {
      await prepareConfigurationRelease(repository, runner, component);
      continue;
    }
    if (!startsAfterDelivery(repository.environment, component)) {
      continue;
    }
    await prepareConfigurationRelease(repository, runner, component);
    await reconcileConfiguration(repository, runner, component, options, true);
  }
}
