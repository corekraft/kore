import type {
  PlanCheck,
  Plan,
  ReadRequest,
  WorkPiece,
} from "./judgment-check.js";

export const READ_ROUNDS = 2;

export const RETRIES = 1;

export interface DecisionState {
  readRounds: number;
  refusals: number;
}

export type Next =
  | { step: "read"; reads: ReadRequest[] }
  | { step: "work"; work: WorkPiece[] }
  | { step: "retry"; reason: string }
  | { step: "needs-info"; reason: string };

export function decide(state: DecisionState, checked: PlanCheck): Next {
  if (!checked.ok) {
    return refusedNext(state, checked.error);
  }
  return placed(state, checked.plan);
}

function placed(state: DecisionState, plan: Plan): Next {
  if (plan.kind === "stop") {
    return { step: "needs-info", reason: plan.reason };
  }
  if (plan.kind === "work") {
    return { step: "work", work: plan.work };
  }
  if (state.readRounds >= READ_ROUNDS) {
    return refusedNext(
      state,
      `The plan asks for reads after ${READ_ROUNDS} read rounds, the most one decision may take; it must now be work or stop. Nothing was started.`,
    );
  }
  return { step: "read", reads: plan.reads };
}

function refusedNext(state: DecisionState, reason: string): Next {
  return state.refusals < RETRIES
    ? { step: "retry", reason }
    : { step: "needs-info", reason };
}
