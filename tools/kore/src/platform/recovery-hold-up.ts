import {
  databaseBackupsFlag,
  featureEnabled,
  platformArgocdDeliveryFlag,
  platformSyncWindowFlag,
  type Repository,
} from "../config/index.js";
import { refuseGate } from "../cluster/index.js";
import { readAppImageLock } from "../images/index.js";
import { decideRecoveryHold, type RecoveryHold } from "./recovery-hold.js";

function requireHoldFlags(repository: Repository): void {
  const name = repository.environment.name;
  if (!featureEnabled(repository.environment, platformArgocdDeliveryFlag)) {
    throw new Error(
      `--recover needs ${platformArgocdDeliveryFlag} on in ${name}: the recovery hold is a deny sync window on the Argo CD configuration AppProject, which exists only while that flag is on. Run harness flag activate ${platformArgocdDeliveryFlag} --environment ${name} after its live-run outcome is recorded, or run kore platform up without --recover`,
    );
  }
  if (!featureEnabled(repository.environment, platformSyncWindowFlag)) {
    throw new Error(
      `--recover needs ${platformSyncWindowFlag} on in ${name}: the recovery hold is the configuration AppProject's deny sync window, and that window renders only while the flag is on. Run harness flag activate ${platformSyncWindowFlag} --environment ${name} after its live-run outcome is recorded, or run kore platform up without --recover`,
    );
  }
}

export async function recoveryHoldFor(
  repository: Repository,
  recover: boolean | undefined,
): Promise<RecoveryHold | undefined> {
  if (recover !== true) {
    return undefined;
  }
  requireHoldFlags(repository);
  if (featureEnabled(repository.environment, databaseBackupsFlag)) {
    refuseGate("recover");
  }
  const locked = Object.keys(
    (await readAppImageLock(repository.root, repository.environment.name))
      ?.services ?? {},
  );
  if (locked.length > 0) {
    throw new Error(
      `--recover cannot yet check that the images of ${locked.join(", ")} are copied: it does not run the image copy check for those services, so the hold would not lift on a confirmed copy. Run kore platform up without --recover until it does`,
    );
  }
  return decideRecoveryHold({
    environment: repository.environment.name,
    backedUpDatabases: [],
    emptyOnPurpose: [],
    isRestored: () => Promise.resolve(false),
    uncopiedServices: () => Promise.resolve([]),
  });
}

export function renderRecoveryHold(
  environment: string,
  hold: RecoveryHold,
): string {
  if (!hold.held) {
    return `Recovery hold is requested in ${environment}, and no blocker is recorded. Argo CD does not deny syncs yet: the hold is not set on the configuration AppProject.`;
  }
  return [
    `Recovery hold is requested in ${environment}, but Argo CD does not deny syncs yet: the hold is not set on the configuration AppProject. Still blocking the hold:`,
    ...hold.blockers.map(
      (blocker) => `- ${blocker.reason}. Clear it with: ${blocker.clearedBy}`,
    ),
    "Nothing lifts the hold yet, so it stays after this run.",
  ].join("\n");
}
