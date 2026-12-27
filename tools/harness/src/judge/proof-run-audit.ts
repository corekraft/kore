import { pickActivationProof, type OutcomeRecords } from "../flag/index.js";
import { activationGate, type ProofTarget } from "./activation-gate.js";

export async function proofRunAudit(
  repo: OutcomeRecords,
  target: ProofTarget,
): Promise<string | undefined> {
  const enforced = await activationGate(repo, target);
  if (enforced.proof === undefined) {
    return undefined;
  }
  const gated = await pickActivationProof(
    repo,
    target.flag,
    target.outcomeEnvironment ?? target.environment,
    target.environment,
    {
      release: target.release,
      production: target.production,
      nonprodAccepted: target.nonprodAccepted,
      clearance: target.accepted,
    },
  );
  if (gated.proof !== undefined) {
    return undefined;
  }
  const why =
    gated.refused.length > 0 ? gated.refused.join("; ") : "no proof counts";
  return `${target.flag} in ${target.environment}: the judge accepts the confirmed outcome ${enforced.proof.idea}, but the run gate refuses it: ${why}`;
}
