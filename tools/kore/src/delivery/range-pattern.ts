import {
  correctedPattern,
  type PatternCorrection,
} from "./pattern-correction.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
  strongestPattern,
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
}

export function rangePattern(
  commits: RangeCommit[],
  identitySource: boolean,
  corrections: readonly PatternCorrection[] = [],
): RangePattern {
  const failures: string[] = [];
  const patterns: string[] = [];
  for (const commit of commits) {
    const trailer = safetyTrailer(commit.message);
    const pattern =
      correctedPattern(corrections, commit.sha, trailer)?.right ?? trailer;
    const found = patternFailures({
      pattern,
      changedPaths: commit.changedPaths,
      newFlags: commit.newFlags,
      owner: THIS_COMMIT,
      ...(identitySource
        ? { identity: { test: identityTrailer(commit.message) } }
        : {}),
    });
    failures.push(...found.map((failure) => `${name(commit)}: ${failure}`));
    if (found.length === 0 && pattern !== undefined) {
      patterns.push(pattern);
    }
  }
  return {
    failures,
    pattern: failures.length === 0 ? strongestPattern(patterns) : undefined,
  };
}

function name(commit: RangeCommit): string {
  const subject = commit.message.trim().split("\n")[0] ?? "";
  return `commit ${commit.sha.slice(0, SHORT_SHA)} (${subject})`;
}
