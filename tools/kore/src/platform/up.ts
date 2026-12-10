import {
  featureEnabled,
  gatewayNamespaceMarksFlag,
  isLocalProvider,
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
  refuseWhileHoldLive,
} from "./handover.js";
import { writePlatformState } from "./platform-state.js";

export async function platformUp(
  repository: Repository,
  runner: Runner,
  options: { recover?: boolean | undefined } = {},
): Promise<void> {
  await bootstrapControllers(repository, runner, {
    orphanCheck: "caller",
    recover: options.recover,
  });
  await refuseWhileHoldLive(repository, runner);
  if (isLocalProvider(repository.environment)) {
    await installLocalTrust(repository, runner);
  } else if (
    featureEnabled(repository.environment, gatewayNamespaceMarksFlag)
  ) {
    await ensureGatewayNamespace(repository, runner);
  }
  await reconcileConfigurations(repository, runner);
  if (orphanCheckDeferred(repository)) {
    await assertNoOrphanedReleases(repository, runner);
  }
  await awaitArgocdDelivery(repository, runner);
  await reconcileStagedConfigurations(repository, runner);
  await awaitSigninApplications(repository, runner);
  await enrollPlatformNamespaces(repository, runner);
  await openApplicationAdmission(repository, runner);
  await writePlatformState(repository, "ready");
}
