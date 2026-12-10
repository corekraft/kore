import {
  databaseBackupsFlag,
  featureEnabled,
  platformArgocdDeliveryFlag,
  platformSyncWindowFlag,
  type Repository,
} from "../config/index.js";
import { backedUpDatabases } from "../cluster/index.js";
import { readAppImageLock } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import {
  composePlatformDelivery,
  type DeliveryLocks,
} from "./platform-delivery.js";
import { platformUp } from "./up.js";
import { decideRecoveryHold, type RecoveryHold } from "./recovery-hold.js";

function requireDeliveryValues(repository: Repository): void {
  const name = repository.environment.name;
  if (!featureEnabled(repository.environment, platformSyncWindowFlag)) {
    throw new Error(
      `--recover needs ${platformSyncWindowFlag} on in ${name}: the recovery hold is the configuration AppProject's deny sync window, and that window renders only while the flag is on. Turn ${platformSyncWindowFlag} on in the ${name} overlay, or run kore platform up without --recover`,
    );
  }
  if (repository.chartDelivery === undefined) {
    throw new Error(
      `--recover needs the chart delivery values of ${name}, which are composed from --platform-chart-lock; pass the platform-charts.lock.json attached to the release`,
    );
  }
}

export async function recoveryHoldUp(
  repository: Repository,
  runner: Runner,
  recover: boolean | undefined,
): Promise<{ repository: Repository; hold?: RecoveryHold }> {
  if (
    recover !== true ||
    !featureEnabled(repository.environment, platformArgocdDeliveryFlag)
  ) {
    return { repository };
  }
  requireDeliveryValues(repository);
  const backed = featureEnabled(repository.environment, databaseBackupsFlag)
    ? await backedUpDatabases(repository, runner)
    : [];
  const hold = await decideRecoveryHold({
    environment: repository.environment.name,
    backedUpDatabases: backed,
    emptyOnPurpose: [],
    isRestored: () => Promise.resolve(false),
    uncopiedServices: async () =>
      Object.keys(
        (await readAppImageLock(repository.root, repository.environment.name))
          ?.services ?? {},
      ),
  });
  return {
    repository: {
      ...repository,
      chartDelivery: { ...repository.chartDelivery!, maintenanceHold: true },
    },
    hold,
  };
}

export function renderRecoveryHold(
  environment: string,
  hold: RecoveryHold,
): string {
  if (!hold.held) {
    return `Recovery hold is on in ${environment}, and no blocker is recorded. Nothing lifts the hold yet, so Argo CD still denies every sync in the configuration AppProject.`;
  }
  return [
    `Recovery hold is on in ${environment}: Argo CD denies every sync in the configuration AppProject until the hold lifts. Still holding:`,
    ...hold.blockers.map(
      (blocker) => `- ${blocker.reason}. Clear it with: ${blocker.clearedBy}`,
    ),
    "Nothing lifts the hold yet, so it stays after this run.",
  ].join("\n");
}

export async function platformUpWithRecovery(
  repository: Repository,
  runner: Runner,
  locks: DeliveryLocks,
  recover: boolean,
  report: (line: string) => void,
): Promise<void> {
  const composed = await composePlatformDelivery(repository, runner, locks);
  const recovery = await recoveryHoldUp(composed, runner, recover);
  if (recovery.hold !== undefined) {
    report(renderRecoveryHold(repository.environment.name, recovery.hold));
  }
  await platformUp(recovery.repository, runner, { recover });
}
