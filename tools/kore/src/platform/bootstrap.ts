import type { Repository } from "../config/index.js";
import {
  enabledComponents,
  featureEnabled,
  gatewayRollbackOrderFlag,
  isLocalProvider,
} from "../config/index.js";
import {
  assertExpectedCluster,
  assertManagedCluster,
  assertRunningK3dMatchesOverlay,
  ClusterUnavailableError,
  clusterUp,
  refuseGate,
  refuseNonLoopbackPorts,
} from "../cluster/index.js";
import { ensureLocalSigningPublicKey } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { closeExistingAdmissionGate } from "./admission-gate.js";
import { bootstrapComponent } from "./bootstrap-component.js";
import { liveAlertEmail } from "./live-alert-email.js";
import { checkOrphansOrRemove } from "./rollout-removal.js";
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
    await assertManagedCluster(repository, runner);
    return;
  }
  try {
    await assertRunningK3dMatchesOverlay(repository, runner);
    await refuseNonLoopbackPorts(repository.environment, runner);
    await assertExpectedCluster(repository, runner);
  } catch (error) {
    if (!(error instanceof ClusterUnavailableError)) {
      throw error;
    }
    await clusterUp(repository, runner);
    await refuseNonLoopbackPorts(repository.environment, runner);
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
  removeAlertDelivery?: boolean | undefined;
  afterClusterCheck?: ((repository: Repository) => Promise<void>) | undefined;
}

export async function bootstrapControllers(
  repository: Repository,
  runner: Runner,
  options: BootstrapOptions = {},
): Promise<Repository> {
  if (
    options.recover &&
    featureEnabled(repository.environment, "database-backups")
  ) {
    refuseGate("recover");
  }
  await ensureCluster(repository, runner);
  await options.afterClusterCheck?.(repository);
  if (options.refuseLiveHold === true) {
    await refuseWhileHoldLive(repository, runner);
  }
  const filled =
    featureEnabled(repository.environment, "platform-alert-keep") &&
    options.removeAlertDelivery !== true
      ? await liveAlertEmail(repository, runner)
      : repository;
  await closeApplicationAdmission(filled, runner);
  const deferred = orphanCheckDeferred(filled);
  if (!deferred) {
    await checkOrphansOrRemove(filled, runner, options.onHost === true);
  }
  let gatekeeperInstalled = false;
  for (const component of enabledComponents(filled)) {
    if (
      component.phase === "configuration" ||
      component.phase === "enforcement"
    ) {
      continue;
    }
    await bootstrapComponent(filled, runner, component, gatekeeperInstalled, {
      onHost: options.onHost,
    });
    gatekeeperInstalled ||= component.name === "gatekeeper";
  }
  if (isLocalProvider(filled.environment)) {
    await ensureLocalSigningPublicKey(filled, runner);
  }
  if (deferred && options.orphanCheck !== "caller") {
    await checkOrphansOrRemove(filled, runner, options.onHost === true);
  }
  return filled;
}
