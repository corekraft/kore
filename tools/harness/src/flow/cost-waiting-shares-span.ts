// The span printed beside an idea's share of one week's ceiling (#1048): the seconds from the first
// event stamped with the idea to the last, so a size is never read as a rate.

import type { LedgerEvent } from "../ledger/index.js";
import { maxOf, minOf } from "./fold.js";
import { time } from "./github-waits.js";

/**
 * The seconds from an idea's first event to its last, over the events it is given (the idea's own,
 * grouped once by eventsByIdea, #2753); null where it has none.
 */
export function ideaSpanSeconds(own: LedgerEvent[]): number | null {
  const times = own.map(time);
  if (times.length === 0) {
    return null;
  }
  return (maxOf(times) - minOf(times)) / 1000;
}
