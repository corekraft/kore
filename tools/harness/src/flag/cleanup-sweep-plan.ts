import { CLEANUP_EXCLUSIONS } from "./cleanup-sweep-exclusions.js";
import type { CleanupExclusion } from "./cleanup-sweep-exclusions.js";
import type { ManifestEntry } from "./manifest.js";
import type { Proof } from "./proof.js";

export interface SweepSkip {
  flag: string;
  reason: string;
}

export interface SweepPlan {
  candidates: string[];
  skipped: SweepSkip[];
}

export interface SweepPlanInput {
  environment: string;
  manifest: readonly ManifestEntry[];
  features: Readonly<Record<string, boolean>>;
  proofs: ReadonlyMap<string, Proof>;
  exclusions?: readonly CleanupExclusion[];
}

const ENVIRONMENT_REASON = "an environment flag gets no cleanup ticket";
const NO_OUTCOME_REASON =
  "it has no recorded verification outcome, so it gets no cleanup ticket yet";

function isOnInEnvironment(
  entry: ManifestEntry,
  input: SweepPlanInput,
): boolean {
  return (
    entry.applies.includes(input.environment) &&
    entry.retired !== true &&
    input.features[entry.name] === true
  );
}

function skipReason(
  entry: ManifestEntry,
  input: SweepPlanInput,
  exclusions: readonly CleanupExclusion[],
): string | undefined {
  if (entry.kind === "environment") {
    return ENVIRONMENT_REASON;
  }
  if (!input.proofs.has(entry.name)) {
    return NO_OUTCOME_REASON;
  }
  const excluded = exclusions.find((item) => item.flag === entry.name);
  return excluded === undefined
    ? undefined
    : `an open ticket deletes its feature: [${excluded.title}](${excluded.url})`;
}

function byName(a: ManifestEntry, b: ManifestEntry): number {
  if (a.name === b.name) {
    return 0;
  }
  return a.name < b.name ? -1 : 1;
}

export function planCleanupSweep(input: SweepPlanInput): SweepPlan {
  const exclusions = input.exclusions ?? CLEANUP_EXCLUSIONS;
  const candidates: string[] = [];
  const skipped: SweepSkip[] = [];
  const onEntries = input.manifest
    .filter((entry) => isOnInEnvironment(entry, input))
    .sort(byName);
  for (const entry of onEntries) {
    const reason = skipReason(entry, input, exclusions);
    if (reason === undefined) {
      candidates.push(entry.name);
    } else {
      skipped.push({ flag: entry.name, reason });
    }
  }
  return { candidates, skipped };
}
