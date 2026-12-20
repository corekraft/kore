import { featureEnabled, type Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { DrillTarget } from "./backup-drill-target.js";
import {
  auditGrant,
  auditTable,
  DrillCheckError,
  RestoreFailedError,
  type AuditGrant,
  type AuditSnapshot,
  type CanaryCheckDeps,
  type CanaryRow,
  type RestoredDatabase,
} from "./backup-drill-check.js";
import { databaseBackupsFlag } from "./backup-records.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import type { S3Credentials, S3Target } from "./backup-s3.js";

export interface CanaryStorage {
  target: S3Target;
  credentials: S3Credentials;
  fetch?: typeof fetch;
  now?: () => Date;
}

export interface CanaryServer {
  target: DrillTarget;
}

export interface CanaryDrillOptions {
  storage: CanaryStorage;
  runner: Runner;
  server: CanaryServer;
  identity: string;
  scratch: string;
  table: string;
  environment: Pick<Environment, "name" | "features">;
}

const auditorRoleSql = `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${auditGrant.grantee}') THEN CREATE ROLE ${auditGrant.grantee} NOLOGIN; END IF; END $$`;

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

function parseNames(output: string): string[] {
  return output.split("\n").filter((line) => line !== "");
}

function parseGrants(output: string): AuditGrant[] {
  return parseNames(output).map((line) => {
    const [grantee, privilege, extra] = line.split("|");
    if (privilege === undefined || extra !== undefined) {
      throw new RestoreFailedError(
        `a grant of ${auditTable} read as "${line}" is not a grantee and a privilege separated by |; check that ${auditTable} keeps its grant, then run the drill again`,
      );
    }
    return { grantee: grantee ?? "", privilege };
  });
}

async function readAuditTables(
  target: DrillTarget,
  scratch: string,
): Promise<AuditSnapshot> {
  const rows = parseRows(
    await target.psql(
      scratch,
      `SELECT id, label FROM ${auditTable} ORDER BY id`,
    ),
    auditTable,
  );
  const triggers = parseNames(
    await target.psql(
      scratch,
      `SELECT tgname FROM pg_trigger WHERE tgrelid = '${auditTable}'::regclass AND NOT tgisinternal ORDER BY tgname`,
    ),
  );
  const grants = parseGrants(
    await target.psql(
      scratch,
      `SELECT grantee || '|' || privilege_type FROM information_schema.role_table_grants WHERE table_name = '${auditTable}' ORDER BY 1`,
    ),
  );
  return { rows, triggers, grants };
}

async function readAudit(
  target: DrillTarget,
  scratch: string,
): Promise<AuditSnapshot> {
  try {
    return await readAuditTables(target, scratch);
  } catch (error) {
    throw new RestoreFailedError(
      `reading ${auditTable} from scratch database ${scratch} failed: ${messageOf(error)}; the restored database must keep ${auditTable} with its append-only trigger and its grant to ${auditGrant.grantee}, so check that the dump of ${target.name} holds them, then run the drill again`,
      { cause: error },
    );
  }
}

async function dropScratch(
  target: DrillTarget,
  scratch: string,
): Promise<void> {
  try {
    await target.dropDatabase(scratch);
  } catch (error) {
    throw new RestoreFailedError(
      `dropping scratch database ${scratch} failed: ${messageOf(error)}; drop it by hand with DROP DATABASE "${scratch}" in ${target.name}, or the next drill fails at CREATE DATABASE`,
      { cause: error },
    );
  }
}

async function createAuditorRole(target: DrillTarget): Promise<void> {
  try {
    await target.psql("postgres", auditorRoleSql);
  } catch (error) {
    throw new RestoreFailedError(
      `creating the role ${auditGrant.grantee} in ${target.name} failed: ${messageOf(error)}; the dump grants ${auditGrant.privilege} on ${auditTable} to it, so the load would fail; check that the drill may create roles there, then run the drill again; nothing was loaded`,
      { cause: error },
    );
  }
}

export function scratchRestore(
  options: Pick<
    CanaryDrillOptions,
    "server" | "scratch" | "table" | "environment"
  >,
): (plaintext: string) => Promise<RestoredDatabase> {
  const { target } = options.server;
  const { environment } = options;
  const scratch = plainName(options.scratch, "scratch");
  const table = plainName(options.table, "table");
  return async (plaintext) => {
    const createsAuditorRole = featureEnabled(environment, databaseBackupsFlag);
    if (createsAuditorRole) {
      await createAuditorRole(target);
    }
    try {
      await target.loadDump(scratch, plaintext);
    } catch (error) {
      throw new RestoreFailedError(
        `loading the canary dump into scratch database ${scratch} failed: ${messageOf(error)}; no row was read, and only ${scratch} was written`,
        { cause: error },
      );
    }
    let restored: RestoredDatabase | undefined;
    let readFailure: unknown;
    try {
      const output = await target.psql(
        scratch,
        `SELECT id, label FROM ${table} ORDER BY id`,
      );
      restored = {
        rows: parseRows(output, table),
        audit: await readAudit(target, scratch),
      };
    } catch (error) {
      readFailure = error;
    }
    try {
      await dropScratch(target, scratch);
    } catch (dropFailure) {
      if (readFailure === undefined) {
        throw dropFailure;
      }
      throw new RestoreFailedError(
        `reading the rows of ${table} from scratch database ${scratch} failed: ${messageOf(readFailure)}; dropping it then failed too: ${messageOf(dropFailure)}`,
        { cause: readFailure },
      );
    }
    if (restored !== undefined) {
      return restored;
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
  return {
    ...canaryObjects(options.storage),
    serverMajor: () => options.server.target.serverMajor(),
    decrypt: ageDecrypt(options.runner, options.identity),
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
