import { ACCEPTED_PATTERNS } from "./safety-patterns.js";

export interface PatternCorrection {
  sha: string;
  wrong: string;
  right: string;
  ticket: string;
}

export interface IdentityTestCorrection {
  sha: string;
  identityTest: string;
  ticket: string;
}

export type Correction = PatternCorrection | IdentityTestCorrection;

export const PATTERN_CORRECTIONS: readonly Correction[] = [
  {
    sha: "4f7efd2d61038ea135003b6fe5120ad3eabd7430",
    wrong: "branch-by-abstraction",
    right: "feature-flagged",
    ticket: "https://github.com/corekraft/kore/issues/9275",
  },
  {
    sha: "cc4ecb99e751ea665983b44a575dc64ee409974e",
    identityTest: "tests/bff-build.test.mjs",
    ticket: "https://github.com/corekraft/kore/issues/9736",
  },
  {
    sha: "430dcf5d4b65983c9b67af0dd21afce5b4b4ab84",
    identityTest:
      "bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotLaneSubjectsTest.kt",
    ticket: "https://github.com/corekraft/kore/issues/9892",
  },
];

const FULL_SHA = /^[0-9a-f]{40}$/;
const SHORT_SHA = 7;

export function correctionFailures(
  corrections: readonly Correction[],
): string[] {
  const repeated = new Set(
    corrections
      .map((correction) => correction.sha)
      .filter((sha, index, shas) => shas.indexOf(sha) !== index),
  );
  return [
    ...corrections.flatMap(entryFailures),
    ...[...repeated].map(
      (sha) =>
        `pattern correction ${sha}: the sha is listed more than once; keep one entry`,
    ),
  ];
}

export function correctedPattern(
  corrections: readonly Correction[],
  sha: string,
  trailer: string | undefined,
): PatternCorrection | undefined {
  if (correctionFailures(corrections).length > 0) {
    return undefined;
  }
  return corrections.find(
    (correction): correction is PatternCorrection =>
      !isIdentityTestCorrection(correction) &&
      correction.sha === sha &&
      correction.wrong === trailer,
  );
}

export interface CorrectedIdentityTest {
  correction: IdentityTestCorrection | undefined;
  failures: string[];
}

export function correctedIdentityTest(
  corrections: readonly Correction[],
  sha: string,
  identityTest: string | undefined,
): CorrectedIdentityTest {
  if (correctionFailures(corrections).length > 0) {
    return { correction: undefined, failures: [] };
  }
  const correction = corrections.find(
    (entry): entry is IdentityTestCorrection =>
      isIdentityTestCorrection(entry) && entry.sha === sha,
  );
  if (correction === undefined) {
    return { correction: undefined, failures: [] };
  }
  if (identityTest !== undefined) {
    return {
      correction: undefined,
      failures: [
        `pattern correction ${sha}: the commit already has an Identity-test trailer (${identityTest}); remove the identityTest entry ${correction.ticket}`,
      ],
    };
  }
  return { correction, failures: [] };
}

export function correctionWarning(
  correction: Correction,
  subject: string,
): string {
  const commit = `commit ${correction.sha.slice(0, SHORT_SHA)} (${subject})`;
  if (isIdentityTestCorrection(correction)) {
    return `${commit}: Identity-test supplied as ${correction.identityTest} by correction ${correction.ticket}`;
  }
  return `${commit}: safety pattern corrected from ${correction.wrong} to ${correction.right} by correction ${correction.ticket}`;
}

function isIdentityTestCorrection(
  correction: Correction,
): correction is IdentityTestCorrection {
  return "identityTest" in correction;
}

function entryFailures(correction: Correction): string[] {
  const { sha, ticket } = correction;
  const failures: string[] = [];
  if (!FULL_SHA.test(sha)) {
    failures.push(
      `pattern correction ${sha}: the sha must be the full 40 lower-case hex commit id; got "${sha}". Use the full sha from git rev-parse`,
    );
  }
  if (isIdentityTestCorrection(correction)) {
    if (correction.identityTest.trim() === "") {
      failures.push(
        `pattern correction ${sha}: the identityTest is empty; name the test file that this commit adds or changes`,
      );
    }
  } else {
    if (!ACCEPTED_PATTERNS.includes(correction.right)) {
      failures.push(
        `pattern correction ${sha}: the right pattern must be one of ${ACCEPTED_PATTERNS.join(", ")}; got "${correction.right}"`,
      );
    }
    if (correction.wrong === correction.right) {
      failures.push(
        `pattern correction ${sha}: the wrong and right pattern are both ${correction.right}; a correction changes the pattern`,
      );
    }
  }
  if (ticket.trim() === "") {
    failures.push(
      `pattern correction ${sha}: the ticket is empty; name the issue that records the correction`,
    );
  }
  return failures;
}
