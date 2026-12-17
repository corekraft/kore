import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  DrillCheckError,
  RestoreFailedError,
  type CanaryCheckDeps,
  type CanaryRow,
} from "./backup-drill-check.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import type { S3Credentials, S3Target } from "./backup-s3.js";
import {
  dropDatabase,
  loadDump,
  psqlOutput,
  serverMajor,
  type ServerCell,
} from "./restore-target-server.js";

export interface CanaryStorage {
  target: S3Target;
  credentials: S3Credentials;
  fetch?: typeof fetch;
  now?: () => Date;
}

export interface CanaryServer {
  repository: Repository;
  runner: Runner;
  cell: ServerCell;
}

export interface CanaryDrillOptions {
  storage: CanaryStorage;
  server: CanaryServer;
  identity: string;
  scratch: string;
  table: string;
}

const PLAIN_NAME = /^[a-z_][a-z0-9_]*$/;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function plainName(name: string, what: string): string {
  if (!PLAIN_NAME.test(name)) {
    throw new Error(
      `the ${what} name '${name}' is not a plain name: use lowercase letters, digits and underscores, starting with a letter or underscore, because the drill writes it into SQL by name; nothing was run`,
    );
  }
  return name;
}

export function canaryObjects(
  storage: CanaryStorage,
): Pick<CanaryCheckDeps, "list" | "get"> {
  const admin = s3ObjectAdmin(storage);
  return {
    list: (prefix) => admin.list(prefix),
    get: (key) => admin.get(key),
  };
}

export function ageDecrypt(
  runner: Runner,
  identity: string,
): (armored: string) => Promise<string> {
  return async (armored) => {
    try {
      const result = await runner.run(
        "age",
        ["--decrypt", "--identity", identity],
        { capture: true, input: armored },
      );
      return result.stdout;
    } catch (error) {
      throw new Error(
        `age could not decrypt the canary backup with the drill-only identity at ${identity}: ${messageOf(error)}; check that the file exists, is mode 0600 and owned by the drill user, and holds the identity whose public recipient the daily backup job wrote; nothing was loaded`,
        { cause: error },
      );
    }
  };
}

function parseRows(output: string, table: string): CanaryRow[] {
  return output
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [id, label, extra] = line.split("|");
      const number = Number(id);
      if (
        !Number.isInteger(number) ||
        label === undefined ||
        extra !== undefined
      ) {
        throw new RestoreFailedError(
          `a row of ${table} read as "${line}" is not an id and a label separated by |; check that ${table} holds the fixed canary rows, then run the drill again`,
        );
      }
      return { id: number, label };
    });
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
    throw new RestoreFailedError(
      `dropping scratch database ${scratch} failed: ${messageOf(error)}; drop it by hand with DROP DATABASE "${scratch}" in ${cell.cluster}, or the next drill fails at CREATE DATABASE`,
      { cause: error },
    );
  }
}

export function scratchRestore(
  options: CanaryDrillOptions,
): (plaintext: string) => Promise<readonly CanaryRow[]> {
  const { repository, runner, cell } = options.server;
  const scratch = plainName(options.scratch, "scratch");
  const table = plainName(options.table, "table");
  return async (plaintext) => {
    try {
      await loadDump(repository, runner, cell, scratch, {
        create: true,
        replace: false,
        plaintext,
      });
    } catch (error) {
      throw new RestoreFailedError(
        `loading the canary dump into scratch database ${scratch} failed: ${messageOf(error)}; no row was read, and only ${scratch} was written`,
        { cause: error },
      );
    }
    let rows: CanaryRow[] | undefined;
    let readFailure: unknown;
    try {
      const output = await psqlOutput(
        repository,
        runner,
        cell,
        scratch,
        `SELECT id, label FROM ${table} ORDER BY id`,
      );
      rows = parseRows(output, table);
    } catch (error) {
      readFailure = error;
    }
    try {
      await dropScratch(repository, runner, cell, scratch);
    } catch (dropFailure) {
      if (readFailure === undefined) {
        throw dropFailure;
      }
      throw new RestoreFailedError(
        `reading the rows of ${table} from scratch database ${scratch} failed: ${messageOf(readFailure)}; dropping it then failed too: ${messageOf(dropFailure)}`,
        { cause: readFailure },
      );
    }
    if (rows !== undefined) {
      return rows;
    }
    if (readFailure instanceof RestoreFailedError) {
      throw readFailure;
    }
    throw new RestoreFailedError(
      `reading the rows of ${table} from scratch database ${scratch} failed: ${messageOf(readFailure)}; the scratch database was dropped, so run the drill again`,
      { cause: readFailure },
    );
  };
}

export function canaryDrillDeps(options: CanaryDrillOptions): CanaryCheckDeps {
  const { repository, runner, cell } = options.server;
  return {
    ...canaryObjects(options.storage),
    serverMajor: () => serverMajor(repository, runner, cell),
    decrypt: ageDecrypt(runner, options.identity),
    restore: scratchRestore(options),
  };
}

const REFUSED_HTTP = /HTTP 403\b/;

async function refusedRead(
  attempt: () => Promise<unknown>,
  what: string,
): Promise<void> {
  try {
    await attempt();
  } catch (error) {
    if (REFUSED_HTTP.test(messageOf(error))) {
      return;
    }
    throw new DrillCheckError(
      `the drill could not prove that the read credential is refused for ${what}: ${messageOf(error)}; the refusal must be an HTTP 403 before the drill reads the canary, so nothing was read`,
    );
  }
  throw new DrillCheckError(
    `the drill S3 read credential can read ${what}, which is outside the canary prefix: narrow the identity to the canary prefix, then run the drill again; nothing was read`,
  );
}

export function outsidePrefixRefusal(
  storage: CanaryStorage,
  environment: string,
): () => Promise<void> {
  const admin = s3ObjectAdmin(storage);
  const probe = `${environment}/drill-refusal-probe`;
  return async () => {
    await refusedRead(() => admin.get(probe), `the object ${probe}`);
    await refusedRead(
      () => admin.list(`${environment}/`),
      `the listing of ${environment}/`,
    );
  };
}
