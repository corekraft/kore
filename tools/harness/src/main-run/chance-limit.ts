import type { RerunVerdict } from "./chance.js";

export const CHANCE_TICKET_LIMIT = 3;

export interface ChanceFailureCase {
  readonly verdict: RerunVerdict;
  readonly securityTest: boolean;
  readonly chanceFailuresSoFar: number;
}

export interface ChanceOutcome {
  readonly blocks: boolean;
  readonly chanceFailuresToday: number;
  readonly openTicket: boolean;
}

export function judgeChanceFailure(input: ChanceFailureCase): ChanceOutcome {
  requireWholeCount(input.chanceFailuresSoFar);
  const { verdict, securityTest, chanceFailuresSoFar } = input;

  if (verdict === "passed") {
    return {
      blocks: false,
      chanceFailuresToday: chanceFailuresSoFar,
      openTicket: false,
    };
  }
  if (verdict === "failed") {
    return {
      blocks: true,
      chanceFailuresToday: chanceFailuresSoFar,
      openTicket: false,
    };
  }

  const chanceFailuresToday = chanceFailuresSoFar + 1;
  return {
    blocks: securityTest,
    chanceFailuresToday,
    openTicket: chanceFailuresToday === CHANCE_TICKET_LIMIT,
  };
}

function requireWholeCount(count: number): void {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(
      `chanceFailuresSoFar must be a whole number of 0 or more, got ${count}. Pass the chance failures already counted today, starting at 0.`,
    );
  }
}
