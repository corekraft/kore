import { ACCEPTED_PATTERNS } from "./safety-patterns.js";

export interface PatternCorrection {
  sha: string;
  wrong: string;
  right: string;
  ticket: string;
}

export const PATTERN_CORRECTIONS: readonly PatternCorrection[] = [
  {
    sha: "4f7efd2d61038ea135003b6fe5120ad3eabd7430",
    wrong: "branch-by-abstraction",
    right: "feature-flagged",
    ticket: "https://github.com/corekraft/kore/issues/9275",
  },
];

const FULL_SHA = /^[0-9a-f]{40}$/;
const SHORT_SHA = 7;

export function correctionFailures(
  corrections: readonly PatternCorrection[],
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
  corrections: readonly PatternCorrection[],
  sha: string,
  trailer: string | undefined,
): PatternCorrection | undefined {
  if (correctionFailures(corrections).length > 0) {
    return undefined;
  }
  return corrections.find(
    (correction) => correction.sha === sha && correction.wrong === trailer,
  );
}

export function correctionWarning(
  correction: PatternCorrection,
  subject: string,
): string {
  return `commit ${correction.sha.slice(0, SHORT_SHA)} (${subject}): safety pattern corrected from ${correction.wrong} to ${correction.right} by correction ${correction.ticket}`;
}

function entryFailures(correction: PatternCorrection): string[] {
  const { sha, wrong, right, ticket } = correction;
  const failures: string[] = [];
  if (!FULL_SHA.test(sha)) {
    failures.push(
      `pattern correction ${sha}: the sha must be the full 40 lower-case hex commit id; got "${sha}". Use the full sha from git rev-parse`,
    );
  }
  if (!ACCEPTED_PATTERNS.includes(right)) {
    failures.push(
      `pattern correction ${sha}: the right pattern must be one of ${ACCEPTED_PATTERNS.join(", ")}; got "${right}"`,
    );
  }
  if (wrong === right) {
    failures.push(
      `pattern correction ${sha}: the wrong and right pattern are both ${right}; a correction changes the pattern`,
    );
  }
  if (ticket.trim() === "") {
    failures.push(
      `pattern correction ${sha}: the ticket is empty; name the issue that records the correction`,
    );
  }
  return failures;
}
