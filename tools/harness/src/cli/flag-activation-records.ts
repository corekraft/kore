import type { Ledger, LedgerEvent } from "../ledger/index.js";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";

export async function recordActivation(
  ledger: Ledger,
  { deps }: CommandContext,
  flag: string,
  environment: string,
  idea: string,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "flag.activated",
    occurredAt: deps.clock.now().toISOString(),
    idea,
    label: `${flag}@${environment}`,
  });
  if (!event.ok) {
    throw new FlagError(
      `${flag} is on in ${environment}, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`harness flag activate ${flag} --environment ${environment}\` to record it.`,
    );
  }
}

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
