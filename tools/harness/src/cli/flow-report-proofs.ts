import type { ProofStart } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

export async function reportProofsOf(
  context: CommandContext,
): Promise<ProofStart[]> {
  const proofs = await verificationProofs(context);
  return "error" in proofs ? [] : proofs;
}
