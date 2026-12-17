import {
  isSafetyPattern,
  PREDICATE_TYPES,
  SAFETY_PATTERNS,
  VERSION,
} from "../delivery/index.js";

export const CHECKLIST_ITEMS = [
  "changes-only-digests-and-attestations",
  "signer-trusted",
  "signature-and-attestations-verify",
  "repository-matches-record",
  "version-greater-than-deployed",
  "digest-not-rejected",
  "digest-in-vps-registry",
  "flags-default-off",
  "pattern-one-of-four",
] as const;
export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number];

export interface RecordChange {
  file: string;
  path: string;
}

export interface CandidateAttestation {
  predicateType: string;
  verified: boolean;
}

export interface CandidateFlag {
  name: string;
  default: boolean;
}

export interface Candidate {
  version: string;
  digest: string;
  signer: string;
  repository: string;
  signatureVerified: boolean;
  attestations: CandidateAttestation[];
  safetyPattern: string;
  flags: CandidateFlag[];
  inVpsRegistry: boolean;
}

export interface BumpFacts {
  changes: RecordChange[];
  recordRepository: string;
  rejectedDigests: string[];
  trustedSigners: string[];
  deployedVersion: string;
  candidate: Candidate;
}

export interface ChecklistFailure {
  item: ChecklistItem;
  message: string;
}

export interface BumpChecklistReport {
  verdict: "pass" | "fail";
  failures: ChecklistFailure[];
}

const RECORD_FIELD = /^spec\.components\.(frontend|bff)\.(digest|attestation)$/;
const SEMANTIC_NUMBERS = /^(\d+)\.(\d+)\.(\d+)/;

function changesFailures(changes: RecordChange[]): string[] {
  if (changes.length === 0) {
    return [
      "the bump changes no record field; a bump must change one component's digest or attestation",
    ];
  }
  const files = [...new Set(changes.map((change) => change.file))];
  const failures: string[] = [];
  if (files.length > 1) {
    failures.push(
      `the bump changes ${files.length} files (${files.join(", ")}); a bump changes one record file, so split the change into one pull request per record`,
    );
  }
  for (const change of changes) {
    if (!RECORD_FIELD.test(change.path)) {
      failures.push(
        `the bump changes ${change.path} in ${change.file}; a bump changes only a component's digest and attestation, so revert that line`,
      );
    }
  }
  return failures;
}

function numbers(version: string): number[] | undefined {
  const match = SEMANTIC_NUMBERS.exec(version);
  return match === null ? undefined : match.slice(1).map(Number);
}

function isGreater(candidate: number[], deployed: number[]): boolean {
  const first = candidate
    .map((part, index) => part - deployed[index]!)
    .find((difference) => difference !== 0);
  return first !== undefined && first > 0;
}

function versionFailures(facts: BumpFacts): string[] {
  const { version } = facts.candidate;
  if (!VERSION.test(version)) {
    return [
      `version ${version} is not a semantic version with a commit SHA, such as 1.2.3+abc1234`,
    ];
  }
  const deployed = numbers(facts.deployedVersion);
  if (deployed === undefined) {
    return [
      `deployed version ${facts.deployedVersion} is not a semantic version, so the bump cannot be compared with it`,
    ];
  }
  if (!isGreater(numbers(version)!, deployed)) {
    return [
      `version ${version} is not greater than the deployed ${facts.deployedVersion}; a bump must move the version forward`,
    ];
  }
  return [];
}

function signatureFailures(candidate: Candidate): string[] {
  const failures: string[] = [];
  if (!candidate.signatureVerified) {
    failures.push(
      `the signature of ${candidate.digest} does not verify; run the platform workflow again for this candidate`,
    );
  }
  for (const predicateType of Object.values(PREDICATE_TYPES)) {
    const attestation = candidate.attestations.find(
      (found) => found.predicateType === predicateType,
    );
    if (attestation?.verified !== true) {
      failures.push(
        `the attestation ${predicateType} is missing or does not verify for ${candidate.digest}; run the platform workflow again for this candidate`,
      );
    }
  }
  return failures;
}

export function checkBump(facts: BumpFacts): BumpChecklistReport {
  const { candidate } = facts;
  const checks: Record<ChecklistItem, () => string[]> = {
    "changes-only-digests-and-attestations": () =>
      changesFailures(facts.changes),
    "signer-trusted": () =>
      facts.trustedSigners.includes(candidate.signer)
        ? []
        : [
            `signer ${candidate.signer} is not on the trust list (${facts.trustedSigners.join(", ")}); sign the candidate with a trusted identity`,
          ],
    "signature-and-attestations-verify": () => signatureFailures(candidate),
    "repository-matches-record": () =>
      candidate.repository === facts.recordRepository
        ? []
        : [
            `candidate repository ${candidate.repository} does not match the record repository ${facts.recordRepository}; the attested repository must be the record's`,
          ],
    "version-greater-than-deployed": () => versionFailures(facts),
    "digest-not-rejected": () =>
      facts.rejectedDigests.includes(candidate.digest)
        ? [
            `digest ${candidate.digest} is on the rejected list; a rejected digest is never deployed again, so build a new candidate`,
          ]
        : [],
    "digest-in-vps-registry": () =>
      candidate.inVpsRegistry
        ? []
        : [
            `digest ${candidate.digest} is not in the vps registry; copy it there and verify the copy before the bump`,
          ],
    "flags-default-off": () =>
      candidate.flags
        .filter((flag) => flag.default !== false)
        .map(
          (flag) =>
            `flag ${flag.name} defaults to on; every flag in the manifest must default off`,
        ),
    "pattern-one-of-four": () =>
      isSafetyPattern(candidate.safetyPattern)
        ? []
        : [
            `safety pattern ${candidate.safetyPattern} is not one of ${SAFETY_PATTERNS.join(", ")}; attest one of these patterns`,
          ],
  };
  const failures = CHECKLIST_ITEMS.flatMap((item) =>
    checks[item]().map((message) => ({ item, message })),
  );
  return { verdict: failures.length === 0 ? "pass" : "fail", failures };
}
