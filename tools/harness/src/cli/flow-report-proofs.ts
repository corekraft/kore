import type { ProofStart } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

export async function reportProofsOf(
  context: CommandContext,
): Promise<ProofStart[]> {
  const proofs = await verificationProofs(context);
  if ("error" in proofs) {
    context.deps.stderr(
      `Proof to activation is not read: ${proofs.error} The flow report is built without it.\n`,
    );
    return [];
  }
  return proofs;
}
