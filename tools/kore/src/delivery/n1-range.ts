import type { AppSource } from "./app-source.js";
import { MIGRATIONS_PATH } from "./migration-paths.js";
import { n1Check, type N1Inputs } from "./n1-check.js";

export interface N1RangeResult {
  ran: boolean;
  failures: string[];
}

export async function n1Range(
  source: AppSource,
  inputs: N1Inputs,
): Promise<N1RangeResult> {
  const changes = await source.changes();
  const adds = changes.some(
    (change) =>
      change.status === "A" && change.path.startsWith(MIGRATIONS_PATH),
  );
  if (!adds) {
    return { ran: false, failures: [] };
  }
  return { ran: true, failures: await n1Check(inputs) };
}
