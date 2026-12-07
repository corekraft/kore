import { featureEnabled, type Repository } from "../config/index.js";
import {
  backedUpDatabases,
  clusterDestroy,
  clusterStop,
  guardDestroy,
  restorableBackup,
  type DestroyBackupOutcome,
} from "../cluster/index.js";
import type { ProcessControl, Runner } from "../runtime/index.js";
import { stopRegistryForward } from "../images/index.js";

export async function platformStop(
  repository: Repository,
  runner: Runner,
  processes: ProcessControl = {},
  options: { force?: boolean } = {},
): Promise<void> {
  if (repository.environment.provider !== "managed") {
    await stopRegistryForward(repository, processes, options);
  }
  await clusterStop(repository, runner);
}

function writeFinalBackups(outcome: DestroyBackupOutcome): void {
  if (outcome.outcome !== "passed") {
    return;
  }
  for (const { database, location } of outcome.backedUp) {
    process.stderr.write(`final backup of ${database}: ${location}\n`);
  }
}

export async function platformDestroy(
  repository: Repository,
  runner: Runner,
  options: { yes: boolean; purgeData: boolean; force?: boolean },
  processes: ProcessControl = {},
): Promise<void> {
  const removal = async (): Promise<void> => {
    if (repository.environment.provider !== "managed") {
      await stopRegistryForward(repository, processes, options);
    }
    await clusterDestroy(repository, runner, options);
  };
  if (!featureEnabled(repository.environment, "database-backups")) {
    await removal();
    return;
  }
  if (!options.yes) {
    throw new Error(
      "destruction requires --yes (and --purge-data when retained data exists)",
    );
  }
  const outcome = await guardDestroy(
    {
      environment: repository.environment,
      purgeData: options.purgeData,
      retained: await backedUpDatabases(repository, runner),
      restorable: (database) =>
        restorableBackup(database, {
          environment: repository.environment,
          now: new Date(),
          freshness: undefined,
          evidence: { read: async () => [] },
        }),
      takeFinalBackup: async () => ({
        ok: false,
        reason:
          "the on-demand backup (kore data backup, #1649) is not built yet",
      }),
    },
    removal,
  );
  writeFinalBackups(outcome);
}
