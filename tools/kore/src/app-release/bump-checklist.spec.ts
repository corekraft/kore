import { expect, test } from "vitest";
import { PREDICATE_TYPES } from "../delivery/index.js";
import {
  checkBump,
  type BumpFacts,
  type Candidate,
  type ChecklistItem,
} from "./bump-checklist.js";

const digest = `sha256:${"a".repeat(64)}`;
const repository = "corekraft/app-one";

function passingCandidate(): Candidate {
  return {
    version: "1.2.3+abc1234",
    digest,
    signer: "kore-platform",
    repository,
    signatureVerified: true,
    attestations: Object.values(PREDICATE_TYPES).map((predicateType) => ({
      predicateType,
      verified: true,
    })),
    safetyPattern: "feature-flagged",
    flags: [{ name: "new-checkout", default: false }],
    inVpsRegistry: true,
  };
}

function passingFacts(): BumpFacts {
  return {
    changes: [
      { file: "app-one.release.json", path: "spec.components.bff.digest" },
      { file: "app-one.release.json", path: "spec.components.bff.attestation" },
    ],
    recordRepository: repository,
    rejectedDigests: [`sha256:${"b".repeat(64)}`],
    trustedSigners: ["kore-platform"],
    deployedVersion: "1.2.2+def5678",
    candidate: passingCandidate(),
  };
}

function withCandidate(changes: Partial<Candidate>): BumpFacts {
  const facts = passingFacts();
  return { ...facts, candidate: { ...facts.candidate, ...changes } };
}

function expectFailure(
  facts: BumpFacts,
  item: ChecklistItem,
  message: string,
): void {
  expect(checkBump(facts)).toEqual({
    verdict: "fail",
    failures: [{ item, message }],
  });
}

test("a candidate that passes every item gets a pass verdict with no failures", () => {
  expect(checkBump(passingFacts())).toEqual({ verdict: "pass", failures: [] });
});

test("a bump that changes a field other than a digest or attestation names that field", () => {
  expectFailure(
    {
      ...passingFacts(),
      changes: [
        { file: "app-one.release.json", path: "spec.components.bff.replicas" },
      ],
    },
    "changes-only-digests-and-attestations",
    "the bump changes spec.components.bff.replicas in app-one.release.json; a bump changes only a component's digest and attestation, so revert that line",
  );
});

test("a bump that changes two record files names both files", () => {
  expectFailure(
    {
      ...passingFacts(),
      changes: [
        { file: "app-one.release.json", path: "spec.components.bff.digest" },
        { file: "app-two.release.json", path: "spec.components.bff.digest" },
      ],
    },
    "changes-only-digests-and-attestations",
    "the bump changes 2 files (app-one.release.json, app-two.release.json); a bump changes one record file, so split the change into one pull request per record",
  );
});

test("a bump that changes no record field names the missing change", () => {
  expectFailure(
    { ...passingFacts(), changes: [] },
    "changes-only-digests-and-attestations",
    "the bump changes no record field; a bump must change one component's digest or attestation",
  );
});

test("a signer that is not on the trust list is named", () => {
  expectFailure(
    withCandidate({ signer: "someone-else" }),
    "signer-trusted",
    "signer someone-else is not on the trust list (kore-platform); sign the candidate with a trusted identity",
  );
});

test("a signature that does not verify is named", () => {
  expectFailure(
    withCandidate({ signatureVerified: false }),
    "signature-and-attestations-verify",
    `the signature of ${digest} does not verify; run the platform workflow again for this candidate`,
  );
});

test("an attestation that is missing is named by its predicate type", () => {
  const attestations = passingCandidate().attestations.filter(
    ({ predicateType }) => predicateType !== PREDICATE_TYPES.migrationPlan,
  );
  expectFailure(
    withCandidate({ attestations }),
    "signature-and-attestations-verify",
    `the attestation urn:kore:migration-plan:v1 is missing or does not verify for ${digest}; run the platform workflow again for this candidate`,
  );
});

test("an attested repository that differs from the record repository is named", () => {
  expectFailure(
    withCandidate({ repository: "corekraft/app-other" }),
    "repository-matches-record",
    "candidate repository corekraft/app-other does not match the record repository corekraft/app-one; the attested repository must be the record's",
  );
});

test("a version that is not greater than the deployed one is named", () => {
  expectFailure(
    { ...passingFacts(), deployedVersion: "1.2.3+zzz9999" },
    "version-greater-than-deployed",
    "version 1.2.3+abc1234 is not greater than the deployed 1.2.3+zzz9999; a bump must move the version forward",
  );
});

test("versions compare by number, so 1.10.0 is greater than 1.9.0", () => {
  expect(
    checkBump({
      ...withCandidate({ version: "1.10.0+abc1234" }),
      deployedVersion: "1.9.0+def5678",
    }),
  ).toEqual({ verdict: "pass", failures: [] });
});

test("a version without a commit SHA is named as not a semantic version", () => {
  expectFailure(
    withCandidate({ version: "1.2.4" }),
    "version-greater-than-deployed",
    "version 1.2.4 is not a semantic version with a commit SHA, such as 1.2.3+abc1234",
  );
});

test("a digest on the rejected list is named", () => {
  expectFailure(
    { ...passingFacts(), rejectedDigests: [digest] },
    "digest-not-rejected",
    `digest ${digest} is on the rejected list; a rejected digest is never deployed again, so build a new candidate`,
  );
});

test("a digest that is not in the vps registry is named", () => {
  expectFailure(
    withCandidate({ inVpsRegistry: false }),
    "digest-in-vps-registry",
    `digest ${digest} is not in the vps registry; copy it there and verify the copy before the bump`,
  );
});

test("a flag that defaults on is named by its flag name", () => {
  expectFailure(
    withCandidate({ flags: [{ name: "new-checkout", default: true }] }),
    "flags-default-off",
    "flag new-checkout defaults to on; every flag in the manifest must default off",
  );
});

test("a safety pattern outside the four is named", () => {
  expectFailure(
    withCandidate({ safetyPattern: "hotfix" }),
    "pattern-one-of-four",
    "safety pattern hotfix is not one of no-behaviour-change, feature-flagged, dark-launched, expand-contract; attest one of these patterns",
  );
});

test("a bump with several failed items reports every one, in checklist order", () => {
  const report = checkBump(
    withCandidate({
      signer: "someone-else",
      inVpsRegistry: false,
      safetyPattern: "hotfix",
    }),
  );
  expect(report.verdict).toBe("fail");
  expect(report.failures.map((failure) => failure.item)).toEqual([
    "signer-trusted",
    "digest-in-vps-registry",
    "pattern-one-of-four",
  ]);
});
