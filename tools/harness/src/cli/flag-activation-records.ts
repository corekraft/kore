import type { Ledger, LedgerEvent } from "../ledger/index.js";

export type { Ledger as ActivationLedger } from "../ledger/index.js";

export async function recordedLabels(ledger: Ledger): Promise<Set<string>> {
  const activated = latestByLabel(
    (await ledger.list({ kind: "flag.activated" })).events,
    "flag.activated",
  );
  const pending = latestByLabel(
    (await ledger.list({ kind: "flag.activation-pending" })).events,
    "flag.activation-pending",
  );
  const recorded = new Set<string>();
  for (const [label, activatedAt] of activated) {
    const pendingAt = pending.get(label);
    if (pendingAt === undefined || activatedAt >= pendingAt) {
      recorded.add(label);
    }
  }
  return recorded;
}

function latestByLabel(
  events: LedgerEvent[],
  kind: LedgerEvent["kind"],
): Map<string, number> {
  const latest = new Map<string, number>();
  for (const event of events) {
    if (event.kind !== kind || event.label === undefined) {
      continue;
    }
    const at = Date.parse(event.occurredAt);
    const known = latest.get(event.label);
    if (known === undefined || at > known) {
      latest.set(event.label, at);
    }
  }
  return latest;
}
