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
