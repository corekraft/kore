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

export const FLOW_LIMITS_RULE = "flow-limits";

export type FlowLimitsOutcome =
  { mode: Mode; limits: FlowLimits } | { mode: Mode; error: string };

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
