import { capabilityRung } from "../flow/index.js";
import type { Capability, CapabilityStatus, Finding } from "../kb/index.js";
import {
  decidedOf,
  factsOf,
  type FlagFacts,
  type ItemFacts,
} from "./evidence.js";
import type { GatheredFacts } from "./gather.js";

export interface PlannedStatus {
  capability: Capability;
  computed: CapabilityStatus;
}

export interface Plan {
  statuses: PlannedStatus[];
  problems: Finding[];
}

const NO_FLAG: FlagFacts = {
  declared: false,
  liveRun: false,
  activated: false,
};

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

export function planStatuses(
  capabilities: readonly Capability[],
  adrs: ReadonlyMap<number, string>,
  facts: GatheredFacts,
  asOf: Date,
): Plan {
  const plan: Plan = { statuses: [], problems: [] };
  for (const capability of capabilities) {
    const { items, flag } = itemsAndFlag(capability, facts);
    const computed: CapabilityStatus = decidedOf(capability, items, adrs)
      ? (capabilityRung(factsOf(capability, items, adrs, flag, asOf), asOf) ??
        "decided")
      : "decided";
    plan.statuses.push({ capability, computed });
  }
  return plan;
}
