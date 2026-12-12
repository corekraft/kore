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
import {
  bootstrapControllers,
  openApplicationAdmission,
  orphanCheckDeferred,
} from "./bootstrap.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import { enrollPlatformNamespaces } from "./enrollment.js";
import {
  awaitArgocdDelivery,
  awaitSigninApplications,
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { writePlatformState } from "./platform-state.js";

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
    await assertNoOrphanedReleases(repository, runner);
  }
  await awaitArgocdDelivery(repository, runner);
  await reconcileStagedConfigurations(repository, runner, { onHost });
  await awaitSigninApplications(repository, runner);
  await enrollPlatformNamespaces(repository, runner);
  await openApplicationAdmission(repository, runner);
  await writePlatformState(repository, "ready");
}
