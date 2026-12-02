import type { Runner } from "../runtime/index.js";
import { parseDumpHeader, type DumpHeader } from "./backup-header.js";
import { ageArguments } from "./export.js";

export interface DumpResult {
  plaintext: string;
  header: DumpHeader;
}

export async function dumpDatabase(
  runner: Runner,
  database: string,
): Promise<DumpResult> {
  const result = await runner.run(
    "pg_dump",
    ["--format=plain", "--no-password", `--dbname=${database}`],
    { capture: true },
  );
  return { plaintext: result.stdout, header: parseDumpHeader(result.stdout) };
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
