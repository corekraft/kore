import { featureEnabled, type Repository } from "../config/index.js";
import {
  backedUpDatabases,
  clusterAbsent,
  clusterDestroy,
  clusterStop,
  guardDestroy,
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

const destroyReadRemedy =
  "Nothing was removed. Fix what the detail names, then repeat the destroy.";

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
  beforeRemoval: () => Promise<void> = async () => {},
): Promise<void> {
  const removal = async (): Promise<void> => {
    await beforeRemoval();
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
  if (await clusterAbsent(repository, runner)) {
    await removal();
    return;
  }
  const outcome = await guardDestroy(
    {
      environment: repository.environment,
      purgeData: options.purgeData,
      retained: await backedUpDatabases(repository, runner, destroyReadRemedy),
      restorable: async (database) => ({
        restorable: false,
        database,
        reason: `the freshness and drill records of ${database} are not read by this destroy yet, because their readers are not built, so no backup of it can be shown restorable`,
      }),
      takeFinalBackup: async () => ({
        ok: false,
        reason:
          "the on-demand backup (kore data backup) is not built yet, so no final backup can be taken",
      }),
    },
    removal,
  );
  writeFinalBackups(outcome);
}
