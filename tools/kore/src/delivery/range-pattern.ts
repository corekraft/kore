import {
  correctedIdentityTest,
  correctedPattern,
  correctionWarning,
  type Correction,
} from "./pattern-correction.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
  strongestPattern,
  type IdentityInput,
} from "./safety-pattern.js";

const SHORT_SHA = 7;
const THIS_COMMIT = "this commit";

export interface RangeCommit {
  sha: string;
  message: string;
  changedPaths: string[];
  newFlags: string[];
}

export interface RangePattern {
  failures: string[];
  pattern: string | undefined;
  warnings?: string[] | undefined;
}

export function rangePattern(
  commits: RangeCommit[],
  identitySource: boolean,
  corrections: readonly Correction[] = [],
): RangePattern {
  const failures: string[] = [];
  const warnings: string[] = [];
  const patterns: string[] = [];
  for (const commit of commits) {
    const trailer = safetyTrailer(commit.message);
    const pattern =
      correctedPattern(corrections, commit.sha, trailer)?.right ?? trailer;
    const identity = identityInput(commit, identitySource, corrections);
    failures.push(...identity.failures);
    const found = patternFailures({
      pattern,
      changedPaths: commit.changedPaths,
      newFlags: commit.newFlags,
      owner: THIS_COMMIT,
      ...(identity.identity === undefined
        ? {}
        : { identity: identity.identity }),
    });
    failures.push(...found.map((failure) => `${name(commit)}: ${failure}`));
    if (
      identity.failures.length === 0 &&
      found.length === 0 &&
      identity.warning !== undefined
    ) {
      warnings.push(identity.warning);
    }
    if (found.length === 0 && pattern !== undefined) {
      patterns.push(pattern);
    }
  }
  return {
    failures,
    pattern: failures.length === 0 ? strongestPattern(patterns) : undefined,
    ...(warnings.length === 0 ? {} : { warnings }),
  };
}

function identityInput(
  commit: RangeCommit,
  identitySource: boolean,
  corrections: readonly Correction[],
): {
  identity: IdentityInput | undefined;
  failures: string[];
  warning: string | undefined;
} {
  if (!identitySource) {
    return { identity: undefined, failures: [], warning: undefined };
  }
  const trailer = identityTrailer(commit.message);
  const lookup = correctedIdentityTest(corrections, commit.sha, trailer);
  return {
    identity: {
      test: lookup.correction?.identityTest ?? trailer,
      ...(lookup.correction === undefined
        ? {}
        : {
            correction: {
              sha: lookup.correction.sha,
              ticket: lookup.correction.ticket,
            },
          }),
    },
    failures: lookup.failures,
    warning:
      lookup.correction === undefined
        ? undefined
        : correctionWarning(lookup.correction, subject(commit)),
  };
}

function subject(commit: RangeCommit): string {
  return commit.message.trim().split("\n")[0] ?? "";
}

function name(commit: RangeCommit): string {
  return `commit ${commit.sha.slice(0, SHORT_SHA)} (${subject(commit)})`;
}
