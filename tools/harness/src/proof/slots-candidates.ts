// Turns what the caller read (each flag's items, the open pull requests, the rehearsal records and the lanes-ready positions) into the candidates the slot order plans (plan 18, Step 3; ADR 0194). Pure: nothing is read or written here.
import { chainOf, type ChainGraph } from "./slots-chain.js";
import type { OpenHead, RehearsalSummary, SlotCandidate } from "./slots.js";

/** An open pull request: its number, its head commit, and the issues its body refs. */
export interface OpenPull {
  number: number;
  head: string;
  issues: readonly number[];
}

export interface SlotInputs {
  /** Each flag's items: the issues of the capabilities that name the flag. */
  flags: ReadonlyMap<string, readonly number[]>;
  /** Every open pull request. */
  pulls: readonly OpenPull[];
  /** Every rehearsal record, at any head. */
  rehearsals: readonly RehearsalSummary[];
  /** The files and edges of the work graph. */
  graph: ChainGraph;
  /** An issue's place in its lane's lanes-ready order; undefined when it has none. */
  orderOf: (issue: number) => number | undefined;
}

/** The order a flag with no lanes-ready position takes: after every flag that has one. */
const NO_POSITION = Number.MAX_SAFE_INTEGER;

/** The open pull requests that ref any of the items, each with its number and head, in the order read. */
function openPullsOf(
  items: readonly number[],
  pulls: readonly OpenPull[],
): OpenHead[] {
  return pulls
    .filter((pull) => pull.issues.some((issue) => items.includes(issue)))
    .map((pull) => ({ number: pull.number, head: pull.head }));
}

/** The one head of the open pull requests that ref any of the items; undefined when they are at none or at more than one. */
function headOf(openPulls: readonly OpenHead[]): string | undefined {
  const heads = [...new Set(openPulls.map((pull) => pull.head))];
  return heads.length === 1 ? heads[0] : undefined;
}

/** The lowest lanes-ready position among the items, or the last position when none has one. */
function orderOfItems(
  items: readonly number[],
  orderOf: SlotInputs["orderOf"],
): number {
  const positions = items.flatMap((issue) => {
    const position = orderOf(issue);
    return position === undefined ? [] : [position];
  });
  return positions.length === 0 ? NO_POSITION : Math.min(...positions);
}

/**
 * One candidate per flag that has an open pull request or a rehearsal record, in flag name order.
 * A flag with neither has no slot to take, so it is left out rather than listed as excluded.
 */
export function slotCandidates(inputs: SlotInputs): SlotCandidate[] {
  const candidates: SlotCandidate[] = [];
  for (const flag of [...inputs.flags.keys()].sort()) {
    const items = inputs.flags.get(flag) ?? [];
    const openPulls = openPullsOf(items, inputs.pulls);
    const rehearsals = inputs.rehearsals.filter(
      (record) => record.flag === flag,
    );
    if (openPulls.length === 0 && rehearsals.length === 0) {
      continue;
    }
    const chain = chainOf(items, inputs.graph);
    candidates.push({
      flag,
      head: headOf(openPulls),
      openPulls,
      rehearsals,
      order: orderOfItems(items, inputs.orderOf),
      files: chain.files,
      edges: chain.edges,
      objects: undefined,
    });
  }
  return candidates;
}
