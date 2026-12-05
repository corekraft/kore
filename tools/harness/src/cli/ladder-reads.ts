import type { EnvironmentRecord, Reopen } from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";

export function addRecord(
  records: Map<string, EnvironmentRecord[]>,
  flag: string,
  record: EnvironmentRecord,
): void {
  records.set(flag, [...(records.get(flag) ?? []), record]);
}

export function activationsOf(
  events: readonly LedgerEvent[],
): Map<string, EnvironmentRecord[]> {
  const records = new Map<string, EnvironmentRecord[]>();
  for (const event of events) {
    const label = event.label;
    const at = label?.indexOf("@") ?? -1;
    if (event.kind === "flag.activated" && label !== undefined && at > 0) {
      addRecord(records, label.slice(0, at), {
        environment: label.slice(at + 1),
        at: new Date(event.occurredAt),
      });
    }
  }
  return records;
}

export function reopensOf(
  events: readonly LedgerEvent[],
  listed: ReadonlySet<number>,
): Reopen[] {
  return events.flatMap((event) =>
    event.kind === "issue.reopened" &&
    event.number !== undefined &&
    listed.has(event.number)
      ? [{ number: event.number, at: new Date(event.occurredAt) }]
      : [],
  );
}

export function closesOf(
  events: readonly LedgerEvent[],
  listed: ReadonlySet<number>,
): Map<number, Date> {
  const closes = new Map<number, Date>();
  for (const event of events) {
    if (
      event.kind === "issue.closed" &&
      event.number !== undefined &&
      listed.has(event.number)
    ) {
      const at = new Date(event.occurredAt);
      const earlier = closes.get(event.number);
      if (earlier === undefined || at < earlier) {
        closes.set(event.number, at);
      }
    }
  }
  return closes;
}
