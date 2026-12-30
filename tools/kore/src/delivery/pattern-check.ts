import type { AppCommit, AppSource } from "./app-source.js";
import { parseFlagsManifest, type FlagsManifest } from "./flags-manifest.js";
import {
  PATTERN_CORRECTIONS,
  correctedIdentityTest,
  correctedPattern,
  correctionFailures,
  correctionWarning,
  type Correction,
  type PatternCorrection,
} from "./pattern-correction.js";
import { rangePattern, type RangeCommit } from "./range-pattern.js";
import {
  identityTrailer,
  patternFailures,
  refusedPattern,
  safetyTrailer,
  type IdentityInput,
} from "./safety-pattern.js";
import { ACTIVATION } from "./safety-patterns.js";

const NOTHING_CHANGED = "no-behaviour-change";

export interface PatternCheck {
  reads: PatternReads;
  failures: string[];
  pattern: string | undefined;
  warnings: string[];
}

export async function checkPattern(
  source: AppSource,
  input: { identitySource?: boolean | undefined },
  manifest: FlagsManifest | undefined,
  base: FlagsManifest | undefined,
  corrections: readonly Correction[] = PATTERN_CORRECTIONS,
): Promise<PatternCheck> {
  const refusals = correctionFailures(corrections);
  const reads = await patternReads(source, manifest, base, corrections);
  const commits = await source.commits();
  const turnOnAfterOneCommit =
    commits.length === 1 && reads.pattern === ACTIVATION;
  if (commits.length > 1 || turnOnAfterOneCommit) {
    const ranged = rangePattern(
      commits.map(rangeCommit),
      input.identitySource === true,
      corrections,
    );
    return {
      reads,
      pattern: attestedPattern(ranged.pattern),
      failures: [...refusals, ...ranged.failures],
      warnings: [
        ...commits.flatMap((commit) => rangeWarnings(corrections, commit)),
        ...(ranged.warnings ?? []),
      ],
    };
  }
  const identity = identityInput(input, reads, corrections);
  return {
    reads,
    pattern: attestedPattern(reads.pattern),
    failures: [
      ...refusals,
      ...identity.failures,
      ...patternFailures({
        pattern: reads.pattern,
        changedPaths: reads.changedPaths,
        newFlags: reads.newFlags,
        ...(identity.identity === undefined
          ? {}
          : { identity: identity.identity }),
      }),
    ],
    warnings: [
      ...(reads.correction === undefined
        ? []
        : [correctionWarning(reads.correction, subject(reads.message))]),
      ...(identity.warning === undefined ? [] : [identity.warning]),
    ],
  };
}

export async function turnOnFailures(source: AppSource): Promise<string[]> {
  const commits = await source.commits();
  const judged =
    commits.length > 1
      ? commits.map((commit) => commit.message)
      : [await source.headMessage()];
  return judged.some((message) => safetyTrailer(message) === ACTIVATION)
    ? [refusedPattern(ACTIVATION)]
    : [];
}

function attestedPattern(pattern: string | undefined): string | undefined {
  return pattern === ACTIVATION ? NOTHING_CHANGED : pattern;
}

function rangeWarnings(
  corrections: readonly Correction[],
  commit: AppCommit,
): string[] {
  const correction = correctedPattern(
    corrections,
    commit.sha,
    safetyTrailer(commit.message),
  );
  return correction === undefined
    ? []
    : [correctionWarning(correction, subject(commit.message))];
}

function subject(message: string): string {
  return message.trim().split("\n")[0] ?? "";
}

function rangeCommit(commit: AppCommit): RangeCommit {
  return {
    sha: commit.sha,
    message: commit.message,
    changedPaths: commit.changedPaths,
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
  sha: string;
  message: string;
  pattern: string | undefined;
  correction: PatternCorrection | undefined;
  changedPaths: string[];
  newFlags: string[];
}

async function patternReads(
  source: AppSource,
  manifest: FlagsManifest | undefined,
  base: FlagsManifest | undefined,
  corrections: readonly Correction[],
): Promise<PatternReads> {
  const message = await source.headMessage();
  const trailer = safetyTrailer(message);
  const sha = await source.headSha();
  const correction = correctedPattern(corrections, sha, trailer);
  return {
    sha,
    message,
    pattern: correction?.right ?? trailer,
    correction,
    changedPaths: await source.changedPaths(),
    newFlags: newFlagNames(manifest, base),
  };
}

interface IdentityResult {
  identity: IdentityInput | undefined;
  failures: string[];
  warning: string | undefined;
}

function identityInput(
  input: { identitySource?: boolean | undefined },
  reads: PatternReads,
  corrections: readonly Correction[],
): IdentityResult {
  if (input.identitySource !== true) {
    return { identity: undefined, failures: [], warning: undefined };
  }
  const trailer = identityTrailer(reads.message);
  const lookup = correctedIdentityTest(corrections, reads.sha, trailer);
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
        : correctionWarning(lookup.correction, subject(reads.message)),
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
