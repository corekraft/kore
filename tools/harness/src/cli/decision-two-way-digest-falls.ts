// The falls the two-way digest embeds (plan 18, Step 1b; #2351): the capability ladder's falls, read the way `flow ladder` reads them, from the same readLadder and ladderReport, as of the clock. Read-only; it writes nothing.
import type { DigestFallInput } from "../decision/index.js";
import { ladderReport } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { readLadder } from "./flow-ladder-facts.js";

/** Every fall the ladder reports as of the clock, each with the time it was lost as an ISO time; or the message of the read that failed. */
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
