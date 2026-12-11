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
  repository: Repository,
  runner: Runner,
  options: { recover?: boolean | undefined; onHost?: boolean | undefined } = {},
): Promise<void> {
  const onHost =
    options.onHost === true &&
    featureEnabled(repository.environment, platformRolloutRemoveFlag);
  const filled = await bootstrapControllers(repository, runner, {
    orphanCheck: "caller",
    recover: options.recover,
    refuseLiveHold: true,
    onHost,
  });
  if (isLocalProvider(filled.environment)) {
    await installLocalTrust(filled, runner);
  } else if (featureEnabled(filled.environment, gatewayNamespaceMarksFlag)) {
    await ensureGatewayNamespace(filled, runner);
  }
  await reconcileConfigurations(filled, runner, { onHost });
  if (orphanCheckDeferred(filled)) {
    await assertNoOrphanedReleases(filled, runner);
  }
  await awaitArgocdDelivery(filled, runner);
  await reconcileStagedConfigurations(filled, runner, { onHost });
  await awaitSigninApplications(filled, runner);
  await enrollPlatformNamespaces(filled, runner);
  await openApplicationAdmission(filled, runner);
  await writePlatformState(filled, "ready");
}
