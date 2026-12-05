import type { Ledger, LedgerEvent } from "../ledger/index.js";

const FACTORY = "factory-budget";
const SPAWN_REFUSAL = `${FACTORY}-spawn`;
const UNREADABLE = `${FACTORY}-unreadable`;

export type FactoryOutcome = "refused" | "kept" | "unreadable";

export type FactoryOrigin = "queue" | "spawn";

export interface FactoryVerdict {
  readonly ticket: number;
  readonly outcome: FactoryOutcome;
}

export type FactoryEventKind =
  "queue-refusal" | "spawn-refusal" | "unreadable" | "pass";

const isWriterLaunch = (e: LedgerEvent): boolean =>
  e.kind === "session.launch" && e.role === "writer";

export function factoryWindowsOf(events: readonly LedgerEvent[]): number[] {
  let launches = 0;
  return events.map((e) => {
    const window = launches;
    if (isWriterLaunch(e)) {
      launches += 1;
    }
    return window;
  });
}

export function factoryEventKindOf(
  e: LedgerEvent,
): FactoryEventKind | undefined {
  if (e.label !== FACTORY || e.number === undefined) {
    return undefined;
  }
  if (e.kind === "guard.pass") {
    return "pass";
  }
  if (e.kind !== "guard.audit") {
    return undefined;
  }
  const id = e.id ?? "";
  if (id.startsWith(`${UNREADABLE}:`)) {
    return "unreadable";
  }
  return id.startsWith(`${SPAWN_REFUSAL}:`) ? "spawn-refusal" : "queue-refusal";
}

const REFUSAL_IDS: Record<FactoryOrigin, string> = {
  queue: FACTORY,
  spawn: SPAWN_REFUSAL,
};

type Pending = { kind: "guard.audit" | "guard.pass"; id?: string };

function pendingFor(
  { ticket, outcome }: FactoryVerdict,
  events: readonly LedgerEvent[],
  origin: FactoryOrigin,
): Pending | undefined {
  const windows = factoryWindowsOf(events);
  const current = events.filter(isWriterLaunch).length;
  const index = events.findLastIndex(
    (e) => factoryEventKindOf(e) !== undefined && e.number === ticket,
  );
  const newest = index === -1 ? undefined : events[index];
  const kind = newest === undefined ? undefined : factoryEventKindOf(newest);
  const sameWindow = index !== -1 && windows[index] === current;
  if (outcome === "kept") {
    return kind === "pass" ? undefined : { kind: "guard.pass" };
  }
  if (outcome === "refused") {
    const again = sameWindow && kind !== undefined && kind.endsWith("refusal");
    return again
      ? undefined
      : { kind: "guard.audit", id: `${REFUSAL_IDS[origin]}:${ticket}` };
  }
  const again = sameWindow && kind === "unreadable";
  return again
    ? undefined
    : { kind: "guard.audit", id: `${UNREADABLE}:${ticket}` };
}

export async function recordFactoryVerdicts(
  ledger: Ledger,
  occurredAt: string,
  verdicts: readonly FactoryVerdict[],
  origin: FactoryOrigin,
): Promise<string | undefined> {
  const events = (await ledger.list({})).events;
  for (const verdict of verdicts) {
    const pending = pendingFor(verdict, events, origin);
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
