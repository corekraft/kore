import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export function checkAttestedRepository(
  attested: string,
  recordRepository: string,
): ItemResult {
  if (attested === recordRepository) {
    return passed("attested-repository");
  }
  return failed(
    "attested-repository",
    `the attestation names the repository ${attested}, but the record's repository is ${recordRepository}. To fix: build and attest the digest from the repository that the record names`,
  );
}
