// The evidence each rung of a capability's ladder rests on, from facts already gathered: which items are closed and how, and which flag facts hold in code and in vps (ADR 0193, ADR 0188).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type { RungEvidence } from "../flow/index.js";
import type { Capability } from "../kb/index.js";

/** One item of a capability as the forge reports it, with how it was closed. */
export interface ItemFacts {
  number: number;
  labels: readonly string[];
  closed: boolean;
  /** Closed as completed by a pull request that merged. */
  shippedByMerge: boolean;
}

/** A flag's facts: declared in code, a live run confirmed in vps, and activated in vps. Local facts never reach here (ADR 0188). */
export interface FlagFacts {
  declared: boolean;
  liveRun: boolean;
  activated: boolean;
}

const DECISION = "shape:decision";
const CONTRACT = "shape:contract";
const IMPL = "shape:impl";

/** Every item with the label shipped by a merged pull request, and at least one carries it. */
function shipped(items: readonly ItemFacts[], label: string): boolean {
  const named = items.filter((item) => item.labels.includes(label));
  return named.length > 0 && named.every((item) => item.shippedByMerge);
}

/**
 * Which rungs' evidence holds for one capability. `items` are its items' facts; a flag
 * capability reads its flag facts, and a flag: none capability reads its impl items only
 * and is never proven or live, since it has no flag to prove (ADR 0193, #2281).
 */
export function rungEvidence(
  capability: Capability,
  items: readonly ItemFacts[],
  adrs: ReadonlyMap<number, string>,
  flag: FlagFacts,
): RungEvidence {
  const decidedByAdr = capability.decidedBy.some(
    (number) => adrs.get(number) === "accepted",
  );
  const decidedByItem = items.some(
    (item) => item.labels.includes(DECISION) && item.closed,
  );
  const named = capability.flag.kind === "flag";
  return {
    decided: decidedByAdr || decidedByItem,
    contract: shipped(items, CONTRACT),
    built: named ? flag.declared : shipped(items, IMPL),
    proven: named && flag.liveRun,
    live: named && flag.activated,
  };
}
