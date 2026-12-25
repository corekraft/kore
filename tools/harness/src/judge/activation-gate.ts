import {
  pickActivationProof,
  type ActivationProof,
  type OutcomeEnvironment,
  type OutcomeRecords,
  type ReleaseLock,
} from "../flag/index.js";

export interface ProofTarget {
  flag: string;
  environment: string;
  outcomeEnvironment?: OutcomeEnvironment;
  release: ReleaseLock | undefined;
  production: boolean;
  accepted: () => Promise<boolean>;
  nonprodAccepted?: (() => Promise<boolean>) | undefined;
}

export async function activationGate(
  repo: OutcomeRecords,
  target: ProofTarget,
): Promise<ActivationProof> {
  const { flag, environment, release, production, nonprodAccepted } = target;
  return pickActivationProof(
    repo,
    flag,
    target.outcomeEnvironment ?? environment,
    environment,
    {
      release,
      production,
      nonprodAccepted,
      clearance: target.accepted,
    },
  );
}
