import type { MatchParts } from "./matcher.js";
import { ownerKeeps } from "./no-default-advisor.js";

export const DOUBT_ADVISOR_REASON =
  "the brief's door is in doubt, so the advisor decides it with a second challenger on a model other than the first's";

export interface DoubtRouting {
  readonly on: boolean;
  readonly charterOn: boolean;
  readonly readable: boolean;
  readonly category: string;
  readonly parts: MatchParts;
  readonly screened: string;
  readonly moneyOnly?: boolean;
  readonly zeroCostOn?: boolean;
}

export function advisorTakesDoubt(input: DoubtRouting): boolean {
  if (!input.on || !input.charterOn || !input.readable) {
    return false;
  }
  return !ownerKeeps({
    category: input.category,
    parts: input.parts,
    screened: input.screened,
    ...(input.moneyOnly === true ? { moneyOnly: true } : {}),
    zeroCostOn: input.zeroCostOn === true,
  });
}
