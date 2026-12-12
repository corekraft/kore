import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { databaseBackupsFlag } from "./backup-records.js";
import { execArgs } from "./export-cluster.js";
import { targetPrimary } from "./restore.js";
import {
  databaseState,
  dropDatabase,
  loadDump,
  psqlOutput,
  type ServerCell,
} from "./restore-target-server.js";

export interface CloneOptions {
  namespace: string;
  cluster: string;
  database: string;
  ceilingBytes: number;
}

export interface CloneResult {
  cloned: true;
  database: string;
  scratch: string;
  sizeBytes: number;
}

export async function cloneDatabase(
  repository: Repository,
  runner: Runner,
  options: CloneOptions,
): Promise<CloneResult> {
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    throw new Error(
      `kore data clone is gated by the flag ${databaseBackupsFlag}, which is off in ${repository.environment.name}, so nothing was read or copied. Turn the flag on only after its live proof is recorded`,
    );
  }
  const { namespace, cluster, database, ceilingBytes } = options;
  const scratch = `${database}_clone`;
  const primary = await targetPrimary(repository, runner, namespace, cluster);
  const cell: ServerCell = { namespace, primary, cluster };
  const sizeText = await psqlOutput(
    repository,
    runner,
    cell,
    "postgres",
    `SELECT pg_database_size('${database}')`,
  );
  const sizeBytes = Number(sizeText);
  if (!/^\d+$/.test(sizeText)) {
    throw new Error(
      `could not read the size of ${database} in ${cluster}, so the clone size ceiling cannot be checked; nothing was dumped or created. Check that the primary is ready, then rerun kore data clone`,
    );
  }
  if (sizeBytes > ceilingBytes) {
    throw new Error(
      `the clone of ${database} is refused before any copy is made: ${cluster} holds ${sizeBytes} bytes, over the clone size ceiling of ${ceilingBytes} bytes. Raise --ceiling-bytes or reduce the database, then rerun kore data clone; nothing was dumped or created`,
    );
  }
  if ((await databaseState(repository, runner, cell, scratch)).exists) {
    throw new Error(
      `${scratch} already exists in ${cluster}: the clone needs a scratch name that no database in ${cluster} has yet. Drop ${scratch}, then rerun kore data clone; nothing was dumped`,
    );
  }
  const dump = await runner.run(
    "kubectl",
    execArgs(repository, namespace, primary, { stdin: false }, [
      "pg_dump",
      "--format=plain",
      "--no-password",
      `--dbname=${database}`,
    ]),
    { capture: true },
  );
  await loadDump(repository, runner, cell, scratch, {
    create: true,
    replace: false,
    plaintext: dump.stdout,
  });
  await dropDatabase(repository, runner, cell, scratch);
  return { cloned: true, database, scratch, sizeBytes };
}
