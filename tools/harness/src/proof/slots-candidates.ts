import { chainOf, type ChainGraph } from "./slots-chain.js";
import type { OpenHead, RehearsalSummary, SlotCandidate } from "./slots.js";

export interface OpenPull {
  number: number;
  head: string;
  issues: readonly number[];
}

export interface SlotInputs {
  flags: ReadonlyMap<string, readonly number[]>;
  pulls: readonly OpenPull[];
  rehearsals: readonly RehearsalSummary[];
  graph: ChainGraph;
  orderOf: (issue: number) => number | undefined;
}

const NO_POSITION = Number.MAX_SAFE_INTEGER;

function openPullsOf(
  items: readonly number[],
  pulls: readonly OpenPull[],
): OpenHead[] {
  return pulls
    .filter((pull) => pull.issues.some((issue) => items.includes(issue)))
    .map((pull) => ({ number: pull.number, head: pull.head }));
}

function headOf(openPulls: readonly OpenHead[]): string | undefined {
  const heads = [...new Set(openPulls.map((pull) => pull.head))];
  return heads.length === 1 ? heads[0] : undefined;
}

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
