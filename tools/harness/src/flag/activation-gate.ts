import type { OutcomeEnvironment } from "./environment-names.js";
import type { OutcomeRecords } from "./outcome-records.js";
import {
  clearanceProof,
  lockJudge,
  scan,
  type ActivationProof,
} from "./proof.js";
import { nonprodProof } from "./nonprod-proof.js";
import type { ReleaseLock } from "./release-lock.js";
import { failedRuns, withRunGate } from "./run-gate.js";

export interface RunGateTarget {
  release: ReleaseLock | undefined;
  production: boolean;
  nonprodAccepted?: (() => Promise<boolean>) | undefined;
}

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
  target: RunGateTarget,
): Promise<ActivationProof> {
  const judge = lockJudge(target.release);
  const failed = await failedRuns(repo);
  const gated = failed.size > 0 ? withRunGate(judge, failed) : judge;
  const own = await scan(repo, flag, environment, gated, target.production);
  if (
    own.proof !== undefined ||
    !target.production ||
    target.nonprodAccepted === undefined ||
    !(await target.nonprodAccepted())
  ) {
    return own;
  }
  const nonprod = await nonprodProof(repo, flag, gated);
  return {
    proof: nonprod.proof,
    refused: [...own.refused, ...nonprod.refused],
  };
}

export interface ProofPick extends RunGateTarget {
  clearance: () => Promise<boolean>;
}

export async function pickActivationProof(
  repo: OutcomeRecords,
  flag: string,
  outcomeEnvironment: OutcomeEnvironment,
  environment: string,
  pick: ProofPick,
): Promise<ActivationProof> {
  const found = await activationProofWithRunGate(
    repo,
    flag,
    outcomeEnvironment,
    pick,
  );
  if (found.proof !== undefined) {
    return found;
  }
  const cleared = await clearanceProof(repo, flag, environment, pick.clearance);
  return { proof: cleared, refused: found.refused };
}
