import type { DigestFallInput } from "../decision/index.js";
import { ladderReport } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { readLadder } from "./flow-ladder-facts.js";

export async function readFalls(
  context: CommandContext,
): Promise<DigestFallInput[] | string> {
  const flow = await readLadder(context);
  if ("error" in flow) {
    return flow.error;
  }
  const report = ladderReport(
    {
      capabilities: flow.capabilities,
      items: flow.items,
      reverts: flow.reverts,
      reopens: flow.reopens,
      closes: flow.closes,
      adrs: flow.adrs,
      proofs: flow.proofs,
      activations: flow.activations,
    },
    context.deps.clock.now(),
  );
  return report.falls.map((fall) => ({
    capability: fall.capability,
    product: fall.product,
    rung: fall.rung,
    at: fall.at.toISOString(),
  }));
}
