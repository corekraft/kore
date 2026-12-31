import type { TicketFact, TicketFacts, TicketState } from "./plan-reader.js";

export interface Fact {
  state: TicketState;
  blockedBy?: number[] | null;
}

export const url = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;

export const ticked = (issue: number) => `- [x] [Shipped work](${url(issue)})`;

export const unticked = (issue: number) => `- [ ] [Open work](${url(issue)})`;

export const planText = (...lines: string[]) => lines.join("\n");

export function facts(entries: Record<number, Fact>): TicketFacts {
  return new Map(
    Object.entries(entries).map(([issue, fact]): [string, TicketFact] => [
      url(Number(issue)),
      { state: fact.state, blockedBy: blockedByOfFact(fact) },
    ]),
  );
}

function blockedByOfFact(fact: Fact): readonly string[] | null {
  if (fact.blockedBy === undefined) {
    return [];
  }
  return fact.blockedBy === null ? null : fact.blockedBy.map(url);
}
