import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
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

const plainDatabaseName = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function cloneGateMessage(environmentName: string): string {
  return `kore data clone is gated by the flag ${databaseBackupsFlag}, which is off in ${environmentName}, so nothing was read or copied. Turn the flag on only after its live proof is recorded`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function dropCommand(
  repository: Repository,
  namespace: string,
  primary: string,
  scratch: string,
): string {
  return `kubectl --context ${repository.environment.kubeContext} --namespace ${namespace} exec ${primary} --container=postgres -- psql --dbname postgres --command 'DROP DATABASE "${scratch}"'`;
}

async function dumpPrimary(
  repository: Repository,
  runner: Runner,
  namespace: string,
  primary: string,
  database: string,
): Promise<RunResult> {
  try {
    return await runner.run(
      "kubectl",
      execArgs(repository, namespace, primary, { stdin: false }, [
        "pg_dump",
        "--format=plain",
        "--no-password",
        `--dbname=${database}`,
      ]),
      { capture: true },
    );
  } catch (error) {
    throw new Error(
      `the dump of ${database} from ${primary} failed (${errorText(error)}); nothing was created, so rerun kore data clone`,
      { cause: error },
    );
  }
}

interface CloneNames {
  database: string;
  scratch: string;
}

async function loadScratch(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  names: CloneNames,
  plaintext: string,
): Promise<void> {
  try {
    await loadDump(repository, runner, cell, names.scratch, {
      create: true,
      replace: false,
      plaintext,
    });
  } catch (error) {
    throw new Error(
      `the clone of ${names.database} into ${names.scratch} failed (${errorText(error)}); rerun kore data clone`,
      { cause: error },
    );
  }
}

async function dropScratch(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  scratch: string,
): Promise<void> {
  try {
    await dropDatabase(repository, runner, cell, scratch);
  } catch (error) {
    throw new Error(
      `the scratch database "${scratch}" was loaded but could not be dropped (${errorText(error)}); drop it with ${dropCommand(repository, cell.namespace, cell.primary, scratch)}, then rerun kore data clone`,
      { cause: error },
    );
  }
}

export async function cloneDatabase(
  repository: Repository,
  runner: Runner,
  options: CloneOptions,
): Promise<CloneResult> {
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    throw new Error(cloneGateMessage(repository.environment.name));
  }
  const { namespace, cluster, database, ceilingBytes } = options;
  if (!plainDatabaseName.test(database)) {
    throw new Error(
      `"${database}" is not a plain database name: use letters, digits and underscores, starting with a letter or an underscore, so the clone can name it in SQL; nothing was read or copied`,
    );
  }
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
  const dump = await dumpPrimary(
    repository,
    runner,
    namespace,
    primary,
    database,
  );
  await loadScratch(
    repository,
    runner,
    cell,
    { database, scratch },
    dump.stdout,
  );
  await dropScratch(repository, runner, cell, scratch);
  return { cloned: true, database, scratch, sizeBytes };
}
