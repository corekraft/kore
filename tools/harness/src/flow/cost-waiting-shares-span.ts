import type { LedgerEvent } from "../ledger/index.js";
import { maxOf, minOf } from "./fold.js";
import { time } from "./github-waits.js";

export function ideaSpanSeconds(own: LedgerEvent[]): number | null {
  const times = own.map(time);
  if (times.length === 0) {
    return null;
  }
  return (maxOf(times) - minOf(times)) / 1000;
}
