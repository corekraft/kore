import {
  activationProof,
  clearanceProof,
  type ActivationProof,
  type OutcomeRecords,
} from "../flag/index.js";
import type { ReleaseLock } from "../flag/index.js";

export interface ProofTarget {
  flag: string;
  environment: string;
  release: ReleaseLock | undefined;
  production: boolean;
  accepted: () => Promise<boolean>;
}

export async function activationGate(
  repo: OutcomeRecords,
  target: ProofTarget,
): Promise<ActivationProof> {
  const { flag, environment, release, production, accepted } = target;
  const found = await activationProof(
    repo,
    flag,
    environment,
    release,
    production,
  );
  if (found.proof !== undefined) {
    return found;
  }
  const cleared = await clearanceProof(repo, flag, environment, accepted);
  return { proof: cleared, refused: found.refused };
}
