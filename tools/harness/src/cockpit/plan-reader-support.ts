import type { TicketFact, TicketFacts } from "./plan-reader.js";

export interface Fact {
  open: boolean;
  blockedBy?: number[];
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
      { open: fact.open, blockedBy: (fact.blockedBy ?? []).map(url) },
    ]),
  );
}
