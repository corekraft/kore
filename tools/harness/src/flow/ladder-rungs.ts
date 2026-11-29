// A capability's rung on the capability ladder, computed from its GitHub facts as of a time (plan 18, step 1b). Pure: the items, the accepted ADR dates, the proofs and the activations come in with the as-of time; nothing is read from GitHub, the ADRs, the ledger or the clock. A rung is the highest one whose fact holds, so a skipped rung still counts. Only kore-vps counts above built: a local outcome or a local activation reaches nothing above built.
import type { CapabilityStatus } from "../kb/index.js";

/** The environment a proof or an activation must be in to count above built. */
const LIVE_ENVIRONMENT = "kore-vps";

/** The rungs, least to most proven. */
export const RUNGS: readonly CapabilityStatus[] = [
  "decided",
  "contract",
  "built",
  "proven",
  "live",
];

/**
 * An item a capability lists, with the role it plays: a decision issue, a contract pull request, or an implementation pull request behind the flag. `doneAt` is when the issue closed or the pull request merged; undefined while it is open or unmerged.
 */
export interface LadderItem {
  role: "decision" | "contract" | "implementation";
  number: number;
  doneAt: Date | undefined;
}

/** A record in one environment at the time it was made: a recorded live outcome or clearance (a proof), or a flag.activated. */
export interface EnvironmentRecord {
  environment: string;
  at: Date;
}

/**
 * One capability's facts for the ladder. The caller reads them: its items from CAPABILITIES.md and GitHub, the accept dates of its accepted ADRs, and its proofs and activations for its flag. A capability with `flag: none` has no activations, so it never reaches live.
 */
export interface CapabilityFacts {
  items: LadderItem[];
  /** When each accepted ADR that decides the capability was accepted. */
  acceptedAdrs: Date[];
  /** Recorded live outcomes and clearances for the flag. */
  proofs: EnvironmentRecord[];
  /** flag.activated records for the flag. */
  activations: EnvironmentRecord[];
}

/** Whether the listed items of one role are all done by the as-of time, and there is at least one such item. */
function allDone(
  items: readonly LadderItem[],
  role: LadderItem["role"],
  at: number,
): boolean {
  const listed = items.filter((item) => item.role === role);
  return (
    listed.length > 0 &&
    listed.every(
      (item) => item.doneAt !== undefined && item.doneAt.getTime() <= at,
    )
  );
}

/** Whether a record in kore-vps was made by the as-of time. */
const onKoreVpsBy =
  (at: number) =>
  (record: EnvironmentRecord): boolean =>
    record.environment === LIVE_ENVIRONMENT && record.at.getTime() <= at;

/**
 * The first moment a capability is live: its earliest activation on kore-vps, or undefined while none is recorded. The live rung reads the same records, so live first holds at this time.
 */
export function firstLiveAt(facts: CapabilityFacts): Date | undefined {
  let first: Date | undefined;
  for (const record of facts.activations) {
    if (
      record.environment === LIVE_ENVIRONMENT &&
      (first === undefined || record.at.getTime() < first.getTime())
    ) {
      first = record.at;
    }
  }
  return first;
}

/**
 * The capability's rung as of the time: the highest rung whose fact holds, or undefined when none does (the capability is not decided yet). Decided needs its decision items all closed, or an accepted ADR, by then; contract and built need every contract or implementation item merged, with at least one listed; proven and live need a kore-vps proof or activation.
 */
export function capabilityRung(
  facts: CapabilityFacts,
  asOf: Date,
): CapabilityStatus | undefined {
  const at = asOf.getTime();
  const reached: Record<CapabilityStatus, boolean> = {
    decided:
      allDone(facts.items, "decision", at) ||
      facts.acceptedAdrs.some((date) => date.getTime() <= at),
    contract: allDone(facts.items, "contract", at),
    built: allDone(facts.items, "implementation", at),
    proven: facts.proofs.some(onKoreVpsBy(at)),
    live: facts.activations.some(onKoreVpsBy(at)),
  };
  return RUNGS.filter((rung) => reached[rung]).at(-1);
}
