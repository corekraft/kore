import type { OutcomeEnvironment } from "./environment-names.js";
import type { OutcomeRecords } from "./outcome-records.js";
import { lockJudge, scan, type ActivationProof } from "./proof.js";
import type { ReleaseLock } from "./release-lock.js";
import { failedRuns, withRunGate } from "./run-gate.js";

export function activationProof(
  repo: OutcomeRecords,
  flag: string,
  environment: OutcomeEnvironment,
  release: ReleaseLock | undefined,
  production = false,
): Promise<ActivationProof> {
  return scan(repo, flag, environment, lockJudge(release), production);
}

export async function activationProofWithRunGate(
  repo: OutcomeRecords,
  flag: string,
  environment: OutcomeEnvironment,
  release: ReleaseLock | undefined,
  production = false,
): Promise<ActivationProof> {
  return scan(
    repo,
    flag,
    environment,
    withRunGate(lockJudge(release), await failedRuns(repo)),
    production,
  );
}
