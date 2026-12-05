import type { Ledger, LedgerEvent } from "../ledger/index.js";

const FACTORY = "factory-budget";

const UNREADABLE_PREFIX = "factory-budget-unreadable";

export type FactoryOutcome = "refused" | "kept" | "unreadable";

export interface FactoryVerdict {
  readonly ticket: number;
  readonly outcome: FactoryOutcome;
}

function windowOf(events: readonly LedgerEvent[]): string {
  return (
    events
      .filter((e) => e.kind === "session.launch" && e.role === "writer")
      .at(-1)?.id ?? "start"
  );
}

function newestFor(
  events: readonly LedgerEvent[],
  ticket: number,
): LedgerEvent | undefined {
  return events
    .filter(
      (e) =>
        (e.kind === "guard.audit" || e.kind === "guard.pass") &&
        e.label === FACTORY &&
        e.number === ticket,
    )
    .at(-1);
}

type Pending = { kind: "guard.audit" | "guard.pass"; id?: string };

function pendingFor(
  { ticket, outcome }: FactoryVerdict,
  events: readonly LedgerEvent[],
  window: string,
): Pending | undefined {
  const newest = newestFor(events, ticket);
  if (outcome === "kept") {
    return newest?.kind === "guard.pass" ? undefined : { kind: "guard.pass" };
  }
  const id =
    outcome === "refused"
      ? `${FACTORY}:${ticket}:${window}`
      : `${UNREADABLE_PREFIX}:${ticket}:${window}`;
  return newest?.id === id ? undefined : { kind: "guard.audit", id };
}

export async function recordFactoryVerdicts(
  ledger: Ledger,
  occurredAt: string,
  verdicts: readonly FactoryVerdict[],
): Promise<string | undefined> {
  const events = (await ledger.list({})).events;
  const window = windowOf(events);
  for (const verdict of verdicts) {
    const pending = pendingFor(verdict, events, window);
    if (pending === undefined) {
      continue;
    }
    const result = await ledger.record({
      source: "terminal",
      kind: pending.kind,
      occurredAt,
      label: FACTORY,
      number: verdict.ticket,
      ...(pending.id === undefined ? {} : { id: pending.id }),
    });
    if (!result.ok) {
      return result.message;
    }
  }
  return undefined;
}
