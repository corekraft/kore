import { ArchiveError } from "./archive-error.js";

export interface Placed<T> {
  readonly position: number;
  readonly item: T;
}

export type Slot<T> =
  | { readonly from: "archive"; readonly position: number; readonly item: T }
  | { readonly from: "live"; readonly position: number; readonly line: string };

const misfit = (position: number) =>
  new ArchiveError(
    `archive does not fit the ledger: an archived event sits at position ${position}, where the ledger has no line for it, so the archive or the ledger is damaged or was edited by hand; do not edit either by hand. Keep every .superseded- and .restored- copy beside the ledger, and restore the ledger from the stage-ledger backup if the ledger-offsite-copy flag keeps one`,
  );

export async function* history<T>(
  archived: AsyncIterable<Placed<T>>,
  live: AsyncIterable<string>,
): AsyncGenerator<Slot<T>> {
  const pending = archived[Symbol.asyncIterator]();
  try {
    let next = await pending.next();
    let position = 0;
    for await (const line of live) {
      if (line === "") {
        continue;
      }
      while (!next.done && next.value.position === position) {
        yield { from: "archive", position, item: next.value.item };
        next = await pending.next();
        position += 1;
      }
      if (!next.done && next.value.position < position) {
        throw misfit(next.value.position);
      }
      yield { from: "live", position, line };
      position += 1;
    }
    while (!next.done) {
      if (next.value.position !== position) {
        throw misfit(next.value.position);
      }
      yield { from: "archive", position, item: next.value.item };
      next = await pending.next();
      position += 1;
    }
  } finally {
    await pending.return?.(undefined);
  }
}
