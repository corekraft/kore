import type { Ledger, LedgerEvent } from "../ledger/index.js";

type Reader = Pick<Ledger, "list">;

const reads = new WeakMap<Reader, Promise<readonly LedgerEvent[]>>();

export function supersessionEvents(
  ledger: Reader,
): Promise<readonly LedgerEvent[]> {
  const known = reads.get(ledger);
  if (known !== undefined) {
    return known;
  }
  const read: Promise<readonly LedgerEvent[]> = ledger
    .list({ kind: "decision.superseded" })
    .then(
      ({ events }) => events,
      (error: unknown) => {
        if (reads.get(ledger) === read) {
          reads.delete(ledger);
        }
        throw error;
      },
    );
  reads.set(ledger, read);
  return read;
}

export function forgetSupersessions(ledger: Reader): void {
  reads.delete(ledger);
}
