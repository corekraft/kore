import type { AppCommit, AppSource } from "./app-source.js";
import { listedIdentityCover } from "./identity-covers.js";
import { parseFlagsManifest, type FlagsManifest } from "./flags-manifest.js";
import { rangePattern, type RangeCommit } from "./range-pattern.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
  type PatternInput,
} from "./safety-pattern.js";

export interface PatternCheck {
  reads: PatternReads;
  failures: string[];
  pattern: string | undefined;
}

export async function checkPattern(
  source: AppSource,
  input: { identitySource?: boolean | undefined },
  manifest: FlagsManifest | undefined,
  base: FlagsManifest | undefined,
): Promise<PatternCheck> {
  const reads = await patternReads(source, manifest, base);
  const commits = await source.commits();
  if (commits.length > 1) {
    return {
      reads,
      ...rangePattern(commits.map(rangeCommit), input.identitySource === true),
    };
  }
  return {
    reads,
    pattern: reads.pattern,
    failures: patternFailures({
      pattern: reads.pattern,
      changedPaths: reads.changedPaths,
      newFlags: reads.newFlags,
      ...identityInput(input, reads.message, commits[0]),
    }),
  };
}

function rangeCommit(commit: AppCommit): RangeCommit {
  return {
    sha: commit.sha,
    message: commit.message,
    changedPaths: commit.changedPaths,
    addedOrChangedPaths: commit.addedOrChangedPaths,
    newFlags: newFlagNames(
      parsedManifest(commit.flagsText),
      parsedManifest(commit.parentFlagsText),
    ),
  };
}

export function parsedManifest(
  text: string | undefined,
): FlagsManifest | undefined {
  return text === undefined ? undefined : parseFlagsManifest(text).manifest;
}

export interface PatternReads {
  message: string;
  pattern: string | undefined;
  changedPaths: string[];
  newFlags: string[];
}

async function patternReads(
  source: AppSource,
  manifest: FlagsManifest | undefined,
  base: FlagsManifest | undefined,
): Promise<PatternReads> {
  const message = await source.headMessage();
  return {
    message,
    pattern: safetyTrailer(message),
    changedPaths: await source.changedPaths(),
    newFlags: newFlagNames(manifest, base),
  };
}

function identityInput(
  input: { identitySource?: boolean | undefined },
  message: string,
  only: AppCommit | undefined,
): Pick<PatternInput, "identity"> {
  if (input.identitySource !== true) {
    return {};
  }
  const test = identityTrailer(message);
  return {
    identity: {
      test,
      listedCover:
        test === undefined &&
        only !== undefined &&
        listedIdentityCover(only.sha, only.addedOrChangedPaths),
    },
  };
}

function newFlagNames(
  manifest: FlagsManifest | undefined,
  base: FlagsManifest | undefined,
): string[] {
  if (manifest === undefined) {
    return [];
  }
  const known = new Set((base?.flags ?? []).map((flag) => flag.name));
  return manifest.flags
    .map((flag) => flag.name)
    .filter((name) => !known.has(name));
}
