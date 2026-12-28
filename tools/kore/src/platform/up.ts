import {
  featureEnabled,
  gatewayNamespaceMarksFlag,
  isLocalProvider,
  platformRolloutRemoveFlag,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  ensureGatewayNamespace,
  installLocalTrust,
} from "../security/index.js";
import { bootstrapControllers, orphanCheckDeferred } from "./bootstrap.js";
import { applyGoldenPathPullSecrets } from "./golden-path-pull-secrets.js";
import {
  awaitArgocdDelivery,
  awaitSigninApplications,
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { checkOrphansOrRemove } from "./rollout-removal.js";
import { closeLeftOpenWindow, finishPlatformUp } from "./up-finish.js";

export async function platformUp(
  initial: Repository,
  runner: Runner,
  options: {
    recover?: boolean | undefined;
    onHost?: boolean | undefined;
    removeAlertDelivery?: boolean | undefined;
  } = {},
): Promise<void> {
  const onHost =
    options.onHost === true &&
    featureEnabled(initial.environment, platformRolloutRemoveFlag);
  const repository = await bootstrapControllers(initial, runner, {
    orphanCheck: "caller",
    recover: options.recover,
    refuseLiveHold: true,
    onHost,
    removeAlertDelivery: options.removeAlertDelivery,
    afterClusterCheck: (checked) => closeLeftOpenWindow(checked, runner),
  });
  if (isLocalProvider(repository.environment)) {
    await installLocalTrust(repository, runner);
  } else if (
    featureEnabled(repository.environment, gatewayNamespaceMarksFlag)
  ) {
    await ensureGatewayNamespace(repository, runner);
  }
  await reconcileConfigurations(repository, runner, { onHost });
  if (orphanCheckDeferred(repository)) {
    await checkOrphansOrRemove(repository, runner, onHost);
  }
  await applyGoldenPathPullSecrets(repository, runner);
  await awaitArgocdDelivery(repository, runner);
  await reconcileStagedConfigurations(repository, runner, { onHost });
  await awaitSigninApplications(repository, runner);
  await finishPlatformUp(repository, runner);
}
