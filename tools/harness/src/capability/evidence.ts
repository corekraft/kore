// The adapter from a capability's evidence to the facts flow's shared rung function reads: its items by role, its accepted ADRs, and its vps proofs and activations, all as of the time given. The rung itself is flow's capabilityRung (ADR 0193, spec #2157, grilling Q7); this file only shapes the facts (ADR 0188 keeps local evidence out).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import type {
  CapabilityFacts,
  EnvironmentRecord,
  LadderItem,
} from "../flow/index.js";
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

/** The environment the vps overlay is: kore-vps (ADR 0188, #2281 Q1). The shared rung function counts only this one above built. */
const VPS_ENVIRONMENT = "kore-vps";

/** Whether an accepted ADR that the capability lists decides it. */
function decidedByAcceptedAdr(
  capability: Capability,
  adrs: ReadonlyMap<number, string>,
): boolean {
  return capability.decidedBy.some((number) => adrs.get(number) === "accepted");
}

/**
 * Whether the capability is decided: an accepted ADR it lists, or a closed decision item. A capability
 * with no decided evidence has no rung, so the status command refuses it (#2281).
 */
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

/**
 * The items passed by role. A closed decision item is done, and one is enough (#2281); a contract or
 * implementation item is done only when it shipped by merge. Items with no shape label are left out.
 */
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

/**
 * The facts the shared rung function reads for one capability, as of the time given. A flag: none
 * capability has no flag to prove or activate, so it gets no proof and no activation.
 */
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
