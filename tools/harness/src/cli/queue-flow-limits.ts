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
import { QueueError } from "./queue-error.js";

/** The guardrail rule the flow limits are held under in .claude/guardrails.yaml. */
export const FLOW_LIMITS_RULE = "flow-limits";

/** The limits lanes-ready reports: the mode the rule is in, and either the figures or the read that failed. */
export type FlowLimitsOutcome =
  { mode: Mode; limits: FlowLimits } | { mode: Mode; error: string };

/**
 * The mode the rule is in, read from the inventory at the repository root, as plan graph-check --all reads
 * its rule (wholeModeOf). An unreadable inventory fails closed: its fix is named, and the run is refused,
 * since the mode is then unknown. A readable inventory that lists the rule in audit never refuses.
 */
async function modeOfRule({ deps }: CommandContext): Promise<Mode> {
  const inventory = await readInventory(
    (path) => deps.fs.readFile(path),
    await deps.root(),
  ).catch((cause: unknown) => {
    if (cause instanceof GuardrailError) {
      throw new QueueError(cause.message);
    }
    throw cause;
  });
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
