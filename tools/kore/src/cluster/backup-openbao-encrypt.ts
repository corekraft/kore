import type { Runner } from "../runtime/index.js";
import {
  assertArmoredAge,
  assertCompleteSnapshot,
} from "./backup-openbao-check.js";
import { ageArguments } from "./export.js";

export async function encryptSnapshot(
  runner: Runner,
  recipients: readonly string[],
  snapshot: Buffer,
): Promise<string> {
  assertCompleteSnapshot(snapshot);
  const result = await runner.run("age", ageArguments(recipients), {
    capture: true,
    inputBytes: snapshot,
  });
  assertArmoredAge(result.stdout);
  return result.stdout;
}
