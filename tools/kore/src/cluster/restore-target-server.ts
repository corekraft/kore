import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { execArgs } from "./export-cluster.js";
import { REPLACE_SCHEMA, tableCount } from "./restore.js";

export interface ServerCell {
  namespace: string;
  primary: string;
  cluster: string;
}

export async function psqlOutput(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  database: string,
  sql: string,
): Promise<string> {
  const result = await runner.run(
    "kubectl",
    execArgs(repository, cell.namespace, cell.primary, { stdin: false }, [
      "psql",
      "--dbname",
      database,
      "--tuples-only",
      "--no-align",
      "--command",
      sql,
    ]),
    { capture: true },
  );
  return result.stdout.trim();
}

export async function serverMajor(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
): Promise<number> {
  const version = await psqlOutput(
    repository,
    runner,
    cell,
    "postgres",
    "SHOW server_version_num",
  );
  const number = Number.parseInt(version, 10);
  if (!Number.isInteger(number) || number < 100000) {
    throw new Error(
      `could not read the PostgreSQL major of ${cell.cluster}: "${version}"; nothing was decrypted. Check that the primary is ready (kore platform status shows it), then rerun kore data restore`,
    );
  }
  return Math.floor(number / 10000);
}

export interface DatabaseState {
  exists: boolean;
  tables: number;
}

export async function databaseState(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  database: string,
): Promise<DatabaseState> {
  const count = await psqlOutput(
    repository,
    runner,
    cell,
    "postgres",
    `SELECT count(*) FROM pg_database WHERE datname = '${database}'`,
  );
  if (count !== "1") {
    return { exists: false, tables: 0 };
  }
  return {
    exists: true,
    tables: await tableCount(repository, runner, cell, database),
  };
}

export interface LoadOptions {
  create: boolean;
  replace: boolean;
  plaintext: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function dropDatabase(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  database: string,
): Promise<void> {
  await psqlOutput(
    repository,
    runner,
    cell,
    "postgres",
    `DROP DATABASE "${database}"`,
  );
}

function dropScratchCommand(
  repository: Repository,
  cell: ServerCell,
  database: string,
): string {
  return `kubectl --context ${repository.environment.kubeContext} --namespace ${cell.namespace} exec ${cell.primary} --container=postgres -- psql --dbname postgres --command 'DROP DATABASE "${database}"'`;
}

async function removeFailedScratch(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  database: string,
  failure: unknown,
): Promise<never> {
  const loadFailed = `the load into scratch database "${database}" in ${cell.cluster} failed: ${errorText(failure)}.`;
  try {
    await psqlOutput(
      repository,
      runner,
      cell,
      "postgres",
      `DROP DATABASE "${database}"`,
    );
  } catch (dropError) {
    throw new Error(
      `${loadFailed} The scratch database could not be removed (${errorText(dropError)}); drop it with ${dropScratchCommand(repository, cell, database)}, then rerun the same command`,
      { cause: failure },
    );
  }
  throw new Error(
    `${loadFailed} The scratch database was removed, so rerun the same command`,
    { cause: failure },
  );
}

export async function loadDump(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
  database: string,
  load: LoadOptions,
): Promise<void> {
  if (load.create) {
    await psqlOutput(
      repository,
      runner,
      cell,
      "postgres",
      `CREATE DATABASE "${database}"`,
    );
  }
  try {
    await runner.run(
      "kubectl",
      execArgs(repository, cell.namespace, cell.primary, { stdin: true }, [
        "psql",
        "--dbname",
        database,
        "-v",
        "ON_ERROR_STOP=1",
        "--single-transaction",
        "--file",
        "-",
      ]),
      {
        capture: true,
        input: load.replace
          ? `${REPLACE_SCHEMA}${load.plaintext}`
          : load.plaintext,
      },
    );
  } catch (failure) {
    if (!load.create) {
      throw failure;
    }
    await removeFailedScratch(repository, runner, cell, database, failure);
  }
}
