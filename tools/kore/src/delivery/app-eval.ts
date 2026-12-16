import { PREDICATE_TYPES, statement, type Statement } from "./attestation.js";
import type { AppSource } from "./app-source.js";
import { checkCandidate } from "./candidate.js";
import { expiredFlags, expiryWarnings } from "./flag-expiry.js";
import {
  parseFlagsManifest,
  type FlagsManifest,
  type ParsedManifest,
} from "./flags-manifest.js";
import {
  migrationCarrier,
  type CarrierInput,
  type CarrierResult,
} from "./migration-carrier.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
  type PatternInput,
} from "./safety-pattern.js";
import {
  plaintextFailures,
  type PlaintextScanInput,
} from "./plaintext-scan.js";

const CHECKS = [
  "flags-manifest",
  "safety-pattern",
  "version-reuse",
  "flag-expiry",
];
const PLAINTEXT_CHECK = "app-repository-plaintext-scan";

export interface EvalInput {
  version: string;
  digest: string;
  published?: Record<string, string> | undefined;
  today: string;
  carriesPlan?: boolean | undefined;
  n1?: CarrierInput["n1"];
  plaintextScan?: PlaintextScanInput | undefined;
  identitySource?: boolean | undefined;
}

export interface EvalAttestations {
  "eval-result": Statement;
  "flags-manifest": Statement;
  "migration-plan": Statement;
}

export interface EvalReport {
  verdict: "pass" | "fail";
  version: string;
  digest: string;
  failures: string[];
  warnings: string[];
  attestations?: EvalAttestations;
}

export async function evaluateApp(
  source: AppSource,
  input: EvalInput,
): Promise<EvalReport> {
  const candidate = checkCandidate({
    version: input.version,
    digest: input.digest,
    published: input.published,
  });
  const flags = await readManifest(source);
  const base = await baseManifest(source);
  const reads = await patternReads(source, flags.manifest, base);
  const { message, pattern, changedPaths, newFlags } = reads;
  const migrations = await migrationCarrier({
    carries: input.carriesPlan === true,
    source,
    message,
    version: input.version,
    pattern,
    changedPaths,
    newFlags,
    retiredFlags: retiredFlagNames(base, flags.manifest),
    n1: input.n1,
  });
  const plaintext = await scanFailures(source, input);
  const failures = [
    ...candidate.failures,
    ...flags.failures,
    ...patternFailures({
      pattern,
      changedPaths,
      newFlags,
      ...identityInput(input, message),
    }),
    ...migrations.failures,
    ...plaintext,
  ];
  const warnings = [
    ...candidate.warnings,
    ...(flags.manifest === undefined
      ? []
      : expiryWarnings(flags.manifest.flags, input.today)),
  ];
  const shared = {
    version: input.version,
    digest: input.digest,
    failures,
    warnings,
  };
  const { manifest } = flags;
  if (failures.length > 0 || manifest === undefined || pattern === undefined) {
    return { verdict: "fail", ...shared };
  }
  return {
    verdict: "pass",
    ...shared,
    attestations: attestationsFor({
      version: input.version,
      digest: input.digest,
      manifest,
      pattern,
      warnings,
      expired: expiredFlags(manifest.flags, input.today),
      plan: migrations.plan,
      scanned: input.plaintextScan !== undefined,
    }),
  };
}

async function scanFailures(
  source: AppSource,
  input: EvalInput,
): Promise<string[]> {
  return input.plaintextScan === undefined
    ? []
    : plaintextFailures(source, input.plaintextScan);
}

export async function safetyPatternFailures(
  source: AppSource,
  input: Pick<EvalInput, "identitySource">,
): Promise<string[]> {
  const flags = await readManifest(source);
  const reads = await patternReads(
    source,
    flags.manifest,
    await baseManifest(source),
  );
  return patternFailures({
    pattern: reads.pattern,
    changedPaths: reads.changedPaths,
    newFlags: reads.newFlags,
    ...identityInput(input, reads.message),
  });
}

interface PatternReads {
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
  input: Pick<EvalInput, "identitySource">,
  message: string,
): Pick<PatternInput, "identity"> {
  return input.identitySource === true
    ? { identity: { test: identityTrailer(message) } }
    : {};
}

async function readManifest(source: AppSource): Promise<ParsedManifest> {
  const text = await source.flagsText();
  if (text === undefined) {
    return {
      failures: [
        "flags.yaml is missing at the app root; declare the service and its flags, an empty list when it has none",
      ],
    };
  }
  return parseFlagsManifest(text);
}

async function baseManifest(
  source: AppSource,
): Promise<FlagsManifest | undefined> {
  const text = await source.baseFlagsText();
  return text === undefined ? undefined : parseFlagsManifest(text).manifest;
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

function retiredFlagNames(
  base: FlagsManifest | undefined,
  head: FlagsManifest | undefined,
): string[] {
  if (base === undefined || head === undefined) {
    return [];
  }
  const kept = new Set(head.flags.map((flag) => flag.name));
  return base.flags.map((flag) => flag.name).filter((name) => !kept.has(name));
}

interface AttestInput {
  version: string;
  digest: string;
  manifest: FlagsManifest;
  pattern: string;
  warnings: string[];
  expired: string[];
  plan: CarrierResult["plan"];
  scanned: boolean;
}

function attestationsFor(input: AttestInput): EvalAttestations {
  const subject = { version: input.version, digest: input.digest };
  return {
    "eval-result": statement({
      predicateType: PREDICATE_TYPES.evalResult,
      ...subject,
      predicate: {
        verdict: "pass",
        version: input.version,
        safetyPattern: input.pattern,
        checks: input.scanned ? [...CHECKS, PLAINTEXT_CHECK] : CHECKS,
        warnings: input.warnings,
        expiredFlags: input.expired,
      },
    }),
    "flags-manifest": statement({
      predicateType: PREDICATE_TYPES.flagsManifest,
      ...subject,
      predicate: input.manifest,
    }),
    "migration-plan": statement({
      predicateType: PREDICATE_TYPES.migrationPlan,
      ...subject,
      predicate: input.plan,
    }),
  };
}
