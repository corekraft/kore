import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import { parseDumpHeader, type DumpHeader } from "./backup-header.js";
import { ageArguments } from "./export.js";

export interface DumpResult {
  plaintext: string;
  header: DumpHeader;
}

export interface DumpConnection {
  host: string;
  user: string;
  password: string;
}

export async function dumpDatabase(
  runner: Runner,
  database: string,
  connection?: DumpConnection,
): Promise<DumpResult> {
  const result = await runner.run(
    "pg_dump",
    ["--format=plain", "--no-password", `--dbname=${database}`],
    connection === undefined
      ? { capture: true }
      : {
          capture: true,
          env: {
            ...process.env,
            PGHOST: connection.host,
            PGUSER: connection.user,
            PGPASSWORD: connection.password,
          },
        },
  );
  return { plaintext: result.stdout, header: parseDumpHeader(result.stdout) };
}

export async function readPassword(
  directory: string,
  cluster: string,
): Promise<string> {
  const path = join(directory, cluster);
  let password: string;
  try {
    password = await readFile(path, "utf8");
  } catch (error) {
    throw new Error(
      `cannot read the password file for ${cluster} at ${path}: ${error instanceof Error ? error.message : String(error)}; mount the password key of Secret ${cluster}-backup as the file ${cluster} in the password directory`,
    );
  }
  if (password === "") {
    throw new Error(
      `the password file for ${cluster} is empty, so pg_dump would have no password to send; check that the password key of Secret ${cluster}-backup is not empty`,
    );
  }
  return password;
}

export async function encryptDump(
  runner: Runner,
  recipients: readonly string[],
  plaintext: string,
): Promise<string> {
  const result = await runner.run("age", ageArguments(recipients), {
    capture: true,
    input: plaintext,
  });
  return result.stdout;
}
