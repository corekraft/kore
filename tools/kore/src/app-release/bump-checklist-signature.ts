import { featureEnabled, type Environment } from "../config/index.js";
import { bumpChecklistFlag } from "./bump-checklist-gate.js";
import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface SignaturePort {
  verifySignature(reference: string): Promise<boolean>;
  verifyAttestation(reference: string, type: string): Promise<boolean>;
}

export function signatureChecksOn(
  environment: Pick<Environment, "features">,
): boolean {
  return featureEnabled(environment, bumpChecklistFlag);
}

export const signatureAttestationTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
] as const;

export async function checkSignatureAndAttestations(
  reference: string,
  signatures: SignaturePort,
): Promise<ItemResult> {
  if (!(await signatures.verifySignature(reference))) {
    return failed(
      "signature-and-attestations",
      `the image signature of ${reference} does not verify. To fix: sign the digest through the platform's app images workflow, then publish the service again`,
    );
  }
  const missing: string[] = [];
  for (const type of signatureAttestationTypes) {
    if (!(await signatures.verifyAttestation(reference, type))) {
      missing.push(type);
    }
  }
  if (missing.length === 0) {
    return passed("signature-and-attestations");
  }
  return failed(
    "signature-and-attestations",
    `the attestations of ${reference} do not verify for ${missing.join(", ")}. To fix: attest the digest with each of these types through the platform's app images workflow, then publish the service again`,
  );
}
