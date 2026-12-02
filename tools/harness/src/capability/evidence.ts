import type {
  CapabilityFacts,
  EnvironmentRecord,
  LadderItem,
} from "../flow/index.js";
import type { Capability } from "../kb/index.js";

export interface ItemFacts {
  number: number;
  labels: readonly string[];
  closed: boolean;
  shippedByMerge: boolean;
}

export interface FlagFacts {
  declared: boolean;
  liveRun: boolean;
  activated: boolean;
}

const DECISION = "shape:decision";
const CONTRACT = "shape:contract";
const IMPL = "shape:impl";

const VPS_ENVIRONMENT = "kore-vps";

function decidedByAcceptedAdr(
  capability: Capability,
  adrs: ReadonlyMap<number, string>,
): boolean {
  return capability.decidedBy.some((number) => adrs.get(number) === "accepted");
}

export function decidedOf(
  capability: Capability,
  items: readonly ItemFacts[],
  adrs: ReadonlyMap<number, string>,
): boolean {
  return (
    decidedByAcceptedAdr(capability, adrs) ||
    items.some((item) => item.labels.includes(DECISION) && item.closed)
  );
}

function ladderItemsOf(items: readonly ItemFacts[], asOf: Date): LadderItem[] {
  const ladder: LadderItem[] = [];
  for (const item of items) {
    const doneAt = item.shippedByMerge ? asOf : undefined;
    if (item.labels.includes(DECISION) && item.closed) {
      ladder.push({ role: "decision", number: item.number, doneAt: asOf });
    }
    if (item.labels.includes(CONTRACT)) {
      ladder.push({ role: "contract", number: item.number, doneAt });
    }
    if (item.labels.includes(IMPL)) {
      ladder.push({ role: "implementation", number: item.number, doneAt });
    }
  }
  return ladder;
}

export function factsOf(
  capability: Capability,
  items: readonly ItemFacts[],
  adrs: ReadonlyMap<number, string>,
  flag: FlagFacts,
  asOf: Date,
): CapabilityFacts {
  const record: EnvironmentRecord = { environment: VPS_ENVIRONMENT, at: asOf };
  const named = capability.flag.kind === "flag";
  return {
    items: ladderItemsOf(items, asOf),
    acceptedAdrs: decidedByAcceptedAdr(capability, adrs) ? [asOf] : [],
    proofs: named && flag.liveRun ? [record] : [],
    activations: named && flag.activated ? [record] : [],
  };
}
