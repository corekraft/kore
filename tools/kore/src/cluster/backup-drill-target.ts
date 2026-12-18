import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  dropDatabase,
  loadDump,
  psqlOutput,
  serverMajor,
  type ServerCell,
} from "./restore-target-server.js";

export interface DrillTarget {
  name: string;
  serverMajor(): Promise<number>;
  psql(database: string, sql: string): Promise<string>;
  loadDump(database: string, plaintext: string): Promise<void>;
  dropDatabase(database: string): Promise<void>;
}

export function clusterDrillTarget(
  repository: Repository,
  runner: Runner,
  cell: ServerCell,
): DrillTarget {
  return {
    name: cell.cluster,
    serverMajor: () => serverMajor(repository, runner, cell),
    psql: (database, sql) =>
      psqlOutput(repository, runner, cell, database, sql),
    loadDump: (database, plaintext) =>
      loadDump(repository, runner, cell, database, {
        create: true,
        replace: false,
        plaintext,
      }),
    dropDatabase: (database) =>
      dropDatabase(repository, runner, cell, database),
  };
}

const LOCAL_NAME = "the local server";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function localDrillTarget(runner: Runner, binDir?: string): DrillTarget {
  const tool = (name: string) => (binDir ? `${binDir}/${name}` : name);
  const psql = async (database: string, sql: string): Promise<string> => {
    const result = await runner.run(
      tool("psql"),
      ["--dbname", database, "--tuples-only", "--no-align", "--command", sql],
      { capture: true },
    );
    return result.stdout.trim();
  };
  const dropLocal = async (database: string): Promise<void> => {
    await runner.run(tool("dropdb"), [database], { capture: true });
  };
  return {
    name: LOCAL_NAME,
    serverMajor: async () => {
      const version = await psql("postgres", "SHOW server_version_num");
      const number = Number.parseInt(version, 10);
      if (!Number.isInteger(number) || number < 100000) {
        throw new Error(
          `could not read the PostgreSQL major of ${LOCAL_NAME}: "${version}"; nothing was decrypted. Check that the local server answers on the socket named by PGHOST, then run the drill again`,
        );
      }
      return Math.floor(number / 10000);
    },
    psql,
    loadDump: async (database, plaintext) => {
      await runner.run(tool("createdb"), [database], { capture: true });
      try {
        await runner.run(
          tool("psql"),
          [
            "--dbname",
            database,
            "-v",
            "ON_ERROR_STOP=1",
            "--single-transaction",
            "--file",
            "-",
          ],
          { capture: true, input: plaintext },
        );
      } catch (failure) {
        const loadFailed = `the load into scratch database "${database}" in ${LOCAL_NAME} failed: ${messageOf(failure)}.`;
        try {
          await dropLocal(database);
        } catch (dropError) {
          throw new Error(
            `${loadFailed} The scratch database could not be removed (${messageOf(dropError)}); drop it with dropdb ${database}, then rerun the same command`,
            { cause: failure },
          );
        }
        throw new Error(
          `${loadFailed} The scratch database was removed, so rerun the same command`,
          { cause: failure },
        );
      }
    },
    dropDatabase: dropLocal,
  };
}
