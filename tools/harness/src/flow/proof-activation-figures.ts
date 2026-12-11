import type { LedgerEvent } from "../ledger/index.js";
import { constraintWindowOf } from "./constraint.js";
import type { Span } from "./intervals.js";
import { proofActivationWaits, type ProofStart } from "./proof-activation.js";

export interface ProofActivationFigure {
  seconds: number;
}

export type ProofActivationFigures = Record<string, ProofActivationFigure>;

export interface ProofActivationFiguresInput {
  events: LedgerEvent[];
  proofs?: ProofStart[];
  asOf: Date;
  since?: Date;
  until?: Date;
}

const secondsOf = (spans: Span[]): number =>
  spans.reduce((total, [from, to]) => total + (to - from), 0) / 1000;

export function proofActivationFigures(
  input: ProofActivationFiguresInput,
): ProofActivationFigures {
  const proofs = input.proofs ?? [];
  const window = constraintWindowOf({ ...input, proofs });
  const waits = proofActivationWaits(
    proofs,
    input.events,
    window,
    new Date(window[1]),
  );
  return Object.fromEntries(
    waits.environments.map((group) => [
      group.environment,
      { seconds: secondsOf(group.resolved) + secondsOf(group.open) },
    ]),
  );
}
