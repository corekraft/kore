import { checkAttestedRepository } from "./bump-checklist-attested-repository.js";
import {
  checkDiffScope,
  type ChangedValue,
} from "./bump-checklist-diff-scope.js";
import { checkSafetyPattern } from "./bump-checklist-safety-pattern.js";
import { checkSignatureAndAttestations } from "./bump-checklist-signature.js";
import { checkSignerTrusted } from "./bump-checklist-signer-trusted.js";

export interface BuildFacts {
  changedValues: ChangedValue[];
  reference: string;
  signer: string;
  trustList: string[];
  signature: { verified: boolean; attestations: string[] };
  attestedRepository: string;
  recordRepository: string;
  safetyPattern: string;
}

export function buildChecks(facts: BuildFacts) {
  return {
    "diff-scope": () =>
      checkDiffScope({ changedValues: async () => facts.changedValues }),
    "signer-trusted": () => checkSignerTrusted(facts.signer, facts.trustList),
    "signature-and-attestations": () =>
      checkSignatureAndAttestations(facts.reference, {
        verifySignature: async () => facts.signature.verified,
        verifyAttestation: async (_reference, type) =>
          facts.signature.attestations.includes(type),
      }),
    "attested-repository": () =>
      checkAttestedRepository(facts.attestedRepository, facts.recordRepository),
    "safety-pattern": () =>
      checkSafetyPattern({ safetyPattern: async () => facts.safetyPattern }),
  };
}
