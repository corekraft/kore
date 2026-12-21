import { listedIdentityCover } from "./identity-covers.js";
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
  addedOrChangedPaths: string[];
  newFlags: string[];
}

export interface RangePattern {
  failures: string[];
  pattern: string | undefined;
}

export function rangePattern(
  commits: RangeCommit[],
  identitySource: boolean,
): RangePattern {
  const failures: string[] = [];
  const patterns: string[] = [];
  for (const commit of commits) {
    const pattern = safetyTrailer(commit.message);
    const test = identityTrailer(commit.message);
    const found = patternFailures({
      pattern,
      changedPaths: commit.changedPaths,
      newFlags: commit.newFlags,
      owner: THIS_COMMIT,
      ...(identitySource
        ? {
            identity: {
              test,
              listedCover:
                test === undefined &&
                listedIdentityCover(commit.sha, commit.addedOrChangedPaths),
            },
          }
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
