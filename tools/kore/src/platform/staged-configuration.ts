import {
  enabledComponents,
  startsAfterDelivery,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { reconcileConfiguration } from "./reconcile.js";
import { prepareConfigurationRelease } from "./release-prerequisites.js";

export async function reconcileStagedConfigurations(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  for (const component of enabledComponents(repository)) {
    if (!startsAfterDelivery(repository.environment, component)) {
      continue;
    }
    await prepareConfigurationRelease(repository, runner, component);
    await reconcileConfiguration(repository, runner, component, {}, true);
  }
}
