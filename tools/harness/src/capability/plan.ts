// Each capability's computed rung: its adapted facts through flow's shared rung function. A capability with no decided evidence has no rung, so it is a problem rather than a status (ADR 0193, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { capabilityRung } from "../flow/index.js";
import type { Capability, CapabilityStatus, Finding } from "../kb/index.js";
import {
  decidedOf,
  factsOf,
  type FlagFacts,
  type ItemFacts,
} from "./evidence.js";
import type { GatheredFacts } from "./gather.js";

/** A capability with the rung its evidence reaches. */
export interface PlannedStatus {
  capability: Capability;
  computed: CapabilityStatus;
}

/** The statuses the evidence gives, and a problem for each capability it gives none to. */
export interface Plan {
  statuses: PlannedStatus[];
  problems: Finding[];
}

const NO_FLAG: FlagFacts = {
  declared: false,
  liveRun: false,
  activated: false,
};

const FIX_DECIDED =
  "close a decision issue among its items (labelled shape:decision), or list an accepted ADR in decided-by; a capability enters CAPABILITIES.md only once it is decided";

/** The facts of a capability's items, in its own order; a flag: none capability reads no flag facts. */
function itemsAndFlag(
  capability: Capability,
  facts: GatheredFacts,
): { items: ItemFacts[]; flag: FlagFacts } {
  const items = capability.items.flatMap((number) => {
    const item = facts.items.get(number);
    return item === undefined ? [] : [item];
  });
  const flag =
    capability.flag.kind === "flag"
      ? (facts.flags.get(capability.flag.name) ?? NO_FLAG)
      : NO_FLAG;
  return { items, flag };
}

/**
 * The status of every capability in file order, as of the time given, and a problem for each whose
 * decision is not evidenced. The rung is flow's shared capabilityRung, so measure reads the same one.
 */
export function planStatuses(
  capabilities: readonly Capability[],
  adrs: ReadonlyMap<number, string>,
  facts: GatheredFacts,
  asOf: Date,
): Plan {
  const plan: Plan = { statuses: [], problems: [] };
  for (const capability of capabilities) {
    const { items, flag } = itemsAndFlag(capability, facts);
    const computed = decidedOf(capability, items, adrs)
      ? capabilityRung(factsOf(capability, items, adrs, flag, asOf), asOf)
      : undefined;
    if (computed === undefined) {
      plan.problems.push({
        file: capability.file,
        line: capability.line,
        message: `capability ${capability.id} has no decided evidence`,
        fix: FIX_DECIDED,
      });
    } else {
      plan.statuses.push({ capability, computed });
    }
  }
  return plan;
}
