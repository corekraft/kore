// The flow limits `queue lanes-ready` reports (plan 18, Flow limits; #2228): flow's figures from the open pull requests, the manifest flags and the counted proofs, and the rule's mode from the guardrail inventory. Read-only. A rule the inventory does not list is audit, as graph-check's whole-graph rule is.
import { flowLimitsOf, type FlowLimits } from "../flow/index.js";
import {
  GuardrailError,
  modeOf,
  readInventory,
  type Mode,
} from "../guardrail/index.js";
import type { CommandContext } from "../runtime/index.js";
import { limitReadsOf } from "./flow-constraint-limit-reads.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

/** The guardrail rule the flow limits are held under in .claude/guardrails.yaml. */
export const FLOW_LIMITS_RULE = "flow-limits";

/** The limits lanes-ready reports: the mode the rule is in, and either the figures or the read that failed. */
export type FlowLimitsOutcome =
  { mode: Mode; limits: FlowLimits } | { mode: Mode; error: string };

/**
 * The mode the rule is in, read from the inventory at the repository root. An inventory that cannot be
 * read gives its fix instead: the mode is then unknown, so the caller reads it as audit and refuses nothing.
 */
async function modeOfRule({
  deps,
}: CommandContext): Promise<Mode | { error: string }> {
  let inventory;
  try {
    inventory = await readInventory(
      (path) => deps.fs.readFile(path),
      await deps.root(),
    );
  } catch (cause) {
    if (cause instanceof GuardrailError) {
      return { error: cause.message };
    }
    throw cause;
  }
  if (
    !inventory.guardrails.some(
      (guardrail) => guardrail.rule === FLOW_LIMITS_RULE,
    )
  ) {
    return "audit";
  }
  return modeOf(inventory, FLOW_LIMITS_RULE);
}

/** The flow limits as of the clock, with the mode the rule is in; the first read that fails stands as its error. */
export async function flowLimitsOutcome(
  context: CommandContext,
): Promise<FlowLimitsOutcome> {
  const mode = await modeOfRule(context);
  if (typeof mode !== "string") {
    return { mode: "audit", error: mode.error };
  }
  const asOf = context.deps.clock.now();
  const reads = await limitReadsOf(context, asOf);
  if ("error" in reads) {
    return { mode, error: reads.error };
  }
  const proofs = await verificationProofs(context);
  if ("error" in proofs) {
    return { mode, error: proofs.error };
  }
  return {
    mode,
    limits: flowLimitsOf({
      asOf,
      pulls: reads.pulls,
      flags: reads.flags,
      proofs,
    }),
  };
}
