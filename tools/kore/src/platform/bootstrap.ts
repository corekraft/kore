import type { Repository } from "../config/index.js";
import {
  enabledComponents,
  featureEnabled,
  gatewayRollbackOrderFlag,
  isLocalProvider,
  platformAlertKeepFlag,
} from "../config/index.js";
import {
  assertExpectedCluster,
  assertRunningK3dMatchesOverlay,
  ClusterUnavailableError,
  clusterUp,
  refuseGate,
} from "../cluster/index.js";
import { ensureLocalSigningPublicKey } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { closeExistingAdmissionGate } from "./admission-gate.js";
import { bootstrapComponent } from "./bootstrap-component.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import { liveAlertEmail } from "./live-alert-email.js";
import { refuseWhileHoldLive } from "./recovery-hold-refusal.js";
export {
  closeGateIfDegraded,
  openApplicationAdmission,
} from "./readiness-gate.js";
export type { GateCheckResult } from "./readiness-gate.js";

async function ensureCluster(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!isLocalProvider(repository.environment)) {
    await assertExpectedCluster(repository, runner);
    return;
  }
  try {
    await assertRunningK3dMatchesOverlay(repository, runner);
    await assertExpectedCluster(repository, runner);
  } catch (error) {
    if (!(error instanceof ClusterUnavailableError)) {
      throw error;
    }
    await clusterUp(repository, runner);
  }
}

export async function closeApplicationAdmission(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  await closeExistingAdmissionGate(repository, runner);
}

export function orphanCheckDeferred(repository: Repository): boolean {
  return featureEnabled(repository.environment, gatewayRollbackOrderFlag);
}

export interface BootstrapOptions {
  orphanCheck?: "bootstrap" | "caller";
  recover?: boolean | undefined;
  refuseLiveHold?: boolean | undefined;
  onHost?: boolean | undefined;
}

export async function bootstrapControllers(
  input: Repository,
  runner: Runner,
  options: BootstrapOptions = {},
): Promise<Repository> {
  if (
    options.recover &&
    featureEnabled(input.environment, "database-backups")
  ) {
    refuseGate("recover");
  }
  await ensureCluster(input, runner);
  if (options.refuseLiveHold === true) {
    await refuseWhileHoldLive(input, runner);
  }
  const repository = featureEnabled(input.environment, platformAlertKeepFlag)
    ? await liveAlertEmail(input, runner)
    : input;
  await closeApplicationAdmission(repository, runner);
  const deferred = orphanCheckDeferred(repository);
  if (!deferred) {
    await assertNoOrphanedReleases(repository, runner);
  }
  let gatekeeperInstalled = false;
  for (const component of enabledComponents(repository)) {
    if (
      component.phase === "configuration" ||
      component.phase === "enforcement"
    ) {
      continue;
    }
    await bootstrapComponent(
      repository,
      runner,
      component,
      gatekeeperInstalled,
      { onHost: options.onHost },
    );
    gatekeeperInstalled ||= component.name === "gatekeeper";
  }
  if (isLocalProvider(repository.environment)) {
    await ensureLocalSigningPublicKey(repository, runner);
  }
  if (deferred && options.orphanCheck !== "caller") {
    await assertNoOrphanedReleases(repository, runner);
  }
  return repository;
}
