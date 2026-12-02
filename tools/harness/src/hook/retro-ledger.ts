import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger, type LedgerEvent } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";

export async function mainLedger(deps: CliDeps): Promise<Ledger | undefined> {
  const main = await mainRoot(deps);
  return main === undefined
    ? undefined
    : new Ledger(deps.fs, deps.clock, deps.ids, join(main, DEFAULT_LEDGER));
}

export async function ledgerEvents(
  deps: CliDeps,
): Promise<LedgerEvent[] | undefined> {
  const ledger = await mainLedger(deps);
  return ledger === undefined ? undefined : (await ledger.list({})).events;
}

export async function sessionRoles(
  deps: CliDeps,
): Promise<Record<string, string>> {
  const events = (await ledgerEvents(deps)) ?? [];
  const roles: Record<string, string> = {};
  const ordered = [...events].sort(
    (a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt),
  );
  for (const { kind, agent, role } of ordered) {
    if (
      kind === "session.launch" &&
      agent !== undefined &&
      role !== undefined
    ) {
      roles[agent] = role;
    }
  }
  return roles;
}
