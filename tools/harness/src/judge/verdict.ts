import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { NONE_PROVEN, type ProvenPaths } from "./identity.js";
import { clusterFacing, type FlagChange, type Hints } from "./hints.js";

// Defined beside the image exemption in hints.ts, which it must not import from here (no cycle); re-exported for callers.
export { clusterFacing };

export interface Assessment {
  patternMatches: boolean;
  patternMismatch?: string;
  clusterFacing: boolean;
  /** What the precheck cannot establish; the judge or a live run must. */
  unverified: string[];
}

const MISMATCH: Record<Pattern, (hints: Hints) => string | undefined> = {
  "no-behaviour-change": (h) =>
    h["noBehaviouralDiff"] === true
      ? undefined
      : `no-behaviour-change, but the diff changes behaviour in: ${(h["behaviouralPaths"] as string[]).join(", ")}`,
  "feature-flagged": (h) =>
    h["flagPresentAndOff"] === true
      ? undefined
      : "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay",
  "dark-launched": (h) => {
    if (h["flagOnlyInLocal"] === true) {
      return undefined;
    }
    const flags = (h["flags"] as FlagChange[] | undefined) ?? [];
    const outside = flags.filter((f) => f.value && f.environment !== "local");
    return outside.length > 0
      ? `dark-launched, but the diff turns on ${outside.map((f) => `${f.flag} in ${f.environment}`).join(", ")}: a flag turned on outside local is an activation: the owner activates it`
      : "dark-launched, but the diff adds no flag that is on only in the local overlay";
  },
  "branch-by-abstraction": (h) =>
    h["oldPathRetained"] === true
      ? undefined
      : `branch-by-abstraction, but the diff deletes the old path: ${(h["deletedFiles"] as string[]).join(", ")}`,
  "expand-contract": (h) =>
    h["additiveOnly"] === true
      ? undefined
      : `expand-contract, but the diff removes ${String(h["netRemovedLines"])} line(s) without replacing them and deletes ${(h["deletedFiles"] as string[]).length} file(s); that is a contract step: name its merged expand PR on an \`Expand step: #<n>\` line, and record \`Expand proof: #<n>\` on the idea issue`,
};

const UNVERIFIED: Record<Pattern, string[]> = {
  "no-behaviour-change": ["behaviour equivalence not verified"],
  "feature-flagged": ["gating not verified"],
  "dark-launched": ["gating not verified"],
  "branch-by-abstraction": ["abstraction seam not verified"],
  "expand-contract": ["compatibility of both steps not verified"],
};

const pathsLeft = (hints: Hints, proven: ProvenPaths): string[] =>
  ((hints["behaviouralPaths"] as string[] | undefined) ?? []).filter(
    (path) => !proven.has(path),
  );

function afterIdentity(
  pattern: Pattern,
  hints: Hints,
  proven: ProvenPaths,
): Hints {
  if (pattern !== "no-behaviour-change" || proven.size === 0) {
    return hints;
  }
  const left = pathsLeft(hints, proven);
  return {
    ...hints,
    behaviouralPaths: left,
    noBehaviouralDiff: left.length === 0,
  };
}

/**
 * Compares the hints to the declared pattern, and lists what remains to be verified.
 * `expandProven` is set only when the precheck has proven a contract's expand step; it
 * excuses a removing diff of expand-contract and nothing else. `identityProven` holds the
 * paths whose parsed or compiled output is identical between base and head; for
 * no-behaviour-change each is no longer behavioural, and a diff left with no unproven
 * cluster-facing path needs no live run.
 */
export function assess(
  pattern: Pattern,
  hints: Hints,
  files: readonly ChangedFile[],
  expandProven = false,
  identityProven: ProvenPaths = NONE_PROVEN,
): Assessment {
  const excused = expandProven && pattern === "expand-contract";
  const effective = afterIdentity(pattern, hints, identityProven);
  const mismatch = excused ? undefined : MISMATCH[pattern](effective);
  const unproven =
    pattern === "no-behaviour-change"
      ? files.filter((f) => !identityProven.has(f.path))
      : files;
  const cluster = clusterFacing(unproven);
  const live =
    pattern === "no-behaviour-change"
      ? "cluster-facing: live run required before merge"
      : "cluster-facing: live proof required before the flag turns on";
  const equivalenceProven =
    pattern === "no-behaviour-change" &&
    pathsLeft(hints, NONE_PROVEN).length > 0 &&
    pathsLeft(hints, identityProven).length === 0;
  return {
    patternMatches: mismatch === undefined,
    ...(mismatch === undefined ? {} : { patternMismatch: mismatch }),
    clusterFacing: cluster,
    unverified: [
      ...(equivalenceProven ? [] : UNVERIFIED[pattern]),
      ...(cluster ? [live] : []),
    ],
  };
}
