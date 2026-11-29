// The ledger's reopens and closes of listed issues, read for flow ladder: a reopen of a listed issue, and the first close the ledger recorded for each. Pure: the events come in as values, and nothing is read from the ledger.
import type { Reopen } from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";

/** Each reopen of a listed issue the ledger recorded, with when it landed; a reopen of any other issue is left out. */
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

/** The first close the ledger recorded for each listed issue, by number: the close a reopen undoes when the issue is open now. */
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
