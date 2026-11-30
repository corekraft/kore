// Fixtures shared by the guard entry's unit specs (guard.spec.ts, guard-terminal.spec.ts,
// guard-writer-budget.spec.ts). Not a unit: it builds test data only (ADR 0098).

import type { Verdict } from "./guard-verdict.js";

/** A rule's block as the evaluator returns it, written out so the guard-verdict helpers stay out of the unit. */
export const blockVerdict = (rule: string, reason: string): Verdict => ({
  action: "block",
  rule,
  message: `[guard:${rule}] ${reason}`,
});
