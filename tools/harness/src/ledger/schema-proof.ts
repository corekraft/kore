import type { Kind } from "./schema.js";

export const MEASUREMENT_PROOF = "measurement";

const ACTIVATION_KINDS: readonly Kind[] = ["flag.activated"];

export interface ProofOrigin {
  proof: typeof MEASUREMENT_PROOF;
}

export const PROOF_RULES = [
  {
    field: "proof",
    check: (value: unknown) => value === MEASUREMENT_PROOF,
    hint: `must be ${MEASUREMENT_PROOF}`,
    kinds: ACTIVATION_KINDS,
    optional: true,
  },
];
