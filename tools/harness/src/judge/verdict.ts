import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { NONE_PROVEN, type ProvenPaths } from "./identity.js";
import { clusterFacing, type FlagChange, type Hints } from "./hints.js";
import type { UndeclaredAppFlag } from "./feature-flags.js";
import type { ClosedIssue } from "./none-evidence.js";
import {
  addedFailures,
  RERUN,
  titleFailures,
  uncheckedFailures,
} from "./none-files.js";
import { UPSTREAM_RULE, type UpstreamGate } from "./upstream-gate.js";

export { clusterFacing };

export interface Assessment {
  patternMatches: boolean;
  patternMismatch?: string;
  clusterFacing: boolean;
  unverified: string[];
  upstreamAudit?: {
    file: string;
    detail: string;
    rule: string;
    gate: string;
    flags: string;
  };
  upstreamPass?: { file: string; rule: string };
}

const isUpstreamGate = (value: unknown): value is UpstreamGate =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  "path" in value &&
  "flags" in value;

const upstreamGatesOf = (hints: Hints): UpstreamGate[] => {
  const gates = hints["upstreamGates"];
  return Array.isArray(gates) && gates.every(isUpstreamGate) ? gates : [];
};

const LEDGER_TEXT = 400;

const moreOf = (left: number, separator: string) =>
  left === 0 ? "" : `${separator}and ${left} more`;

function fitted(items: readonly string[], separator: string): string {
  for (let kept = items.length; ; kept -= 1) {
    const text = `${items.slice(0, kept).join(separator)}${moreOf(items.length - kept, separator)}`;
    if (text.length <= LEDGER_TEXT || kept === 0) {
      return text;
    }
  }
}

function upstreamAuditOf(gates: readonly UpstreamGate[]) {
  return {
    file: gates.map((g) => g.path).join(", "),
    rule: UPSTREAM_RULE,
    gate: fitted(
      gates.map((g) => `${g.name} in ${g.path}`),
      "; ",
    ),
    flags: fitted([...new Set(gates.flatMap((g) => g.flags))].sort(), ", "),
    detail: `would pass: ${gates.map((g) => `${g.name} refuses on ${g.flags.join(", ")} before any other statement`).join("; ")}; reported, not sent back`,
  };
}

function upstreamPassOf(gates: readonly UpstreamGate[]) {
  return {
    file: gates.map((g) => g.path).join(", "),
    rule: UPSTREAM_RULE,
  };
}

function upstreamReportOf(
  held: boolean,
  enforced: boolean,
  gates: readonly UpstreamGate[],
): Pick<Assessment, "upstreamAudit" | "upstreamPass"> {
  if (!held) {
    return {};
  }
  return enforced
    ? { upstreamPass: upstreamPassOf(gates) }
    : { upstreamAudit: upstreamAuditOf(gates) };
}

const listed = (hints: Hints, key: string): string[] =>
  (hints[key] as string[] | undefined) ?? [];

const isClosedIssues = (value: unknown): value is ClosedIssue[] =>
  Array.isArray(value) &&
  value.every(
    (issue: unknown) =>
      typeof issue === "object" &&
      issue !== null &&
      "own" in issue &&
      typeof issue.own === "boolean",
  );

function closesFailures(hints: Hints): string[] {
  if (hints["toolingOnly"] === true) {
    return [];
  }
  const issues = hints["closedIssues"];
  if (!isClosedIssues(issues)) {
    return [`the issues it closes could not be read. ${RERUN}`];
  }
  if (!issues.some((issue) => issue.own)) {
    return ["the pull request closes no issue in its own repository"];
  }
  return issues.flatMap((issue) => {
    if (issue.labels === undefined) {
      return [
        `closed issue ${issue.ref} could not be read, so its labels are unknown: ${issue.cause ?? "no reason was given"}`,
      ];
    }
    return issue.labels.includes("bug")
      ? []
      : [`closed issue ${issue.ref} does not carry label bug`];
  });
}

function overlayFailures(hints: Hints): string[] {
  const unreadable = hints["unreadableOverlays"];
  if (!Array.isArray(unreadable)) {
    return [
      "the overlays could not be read. Check that each environment.yaml parses, then rerun the precheck",
    ];
  }
  return unreadable.map(
    (environment: string) =>
      `the features of the ${environment} overlay could not be read, so its flags are unknown. Check that infra/environments/${environment}/environment.yaml has a features map, then rerun the precheck`,
  );
}

function sourceFailures(hints: Hints): string[] {
  return listed(hints, "unreadableFlagSources").map(
    (path) =>
      `the flag source ${path} could not be read, so the flags it names are unknown. Check that it exists at the merge base, then rerun the precheck`,
  );
}

function noneMismatch(hints: Hints): string | undefined {
  const flags = listed(hints, "flagsOutsideLocal");
  const charter = listed(hints, "charterPaths");
  const external = listed(hints, "externalPaths");
  const failed = [
    flags.length > 0
      ? `the diff turns on ${flags.join(", ")}, which is an activation: a flag on outside local needs a recorded outcome`
      : undefined,
    charter.length > 0
      ? `the diff changes the owner charter (ADR 0222 rule 5): ${charter.join(", ")}`
      : undefined,
    hints["clusterFacing"] === true ? "the diff is cluster-facing" : undefined,
    hints["testChanged"] === true && hints["provenAtBase"] === true
      ? undefined
      : "the diff carries no test change that fails at the merge base",
    external.length > 0
      ? `the diff acts outside the repository or cannot be reverted by git revert: ${external.join(", ")}`
      : undefined,
    ...titleFailures(hints),
    ...closesFailures(hints),
    ...addedFailures(hints),
    ...uncheckedFailures(hints),
    ...overlayFailures(hints),
    ...sourceFailures(hints),
  ].filter((reason): reason is string => reason !== undefined);
  return failed.length === 0 ? undefined : `none, but ${failed.join("; ")}`;
}

interface ActivationHint {
  flips: unknown[];
  refusals: string[];
}

function activationMismatch(hints: Hints): string | undefined {
  const read = hints["activation"] as ActivationHint | undefined;
  if (read === undefined) {
    return "activation, but the judge read no flag activation to check";
  }
  if (read.refusals.length > 0) {
    return `activation, but ${read.refusals.join("; ")}`;
  }
  return read.flips.length > 0
    ? undefined
    : "activation, but it turns no flag on outside local";
}

function overlayEditSuffix(hints: Hints): string {
  const refusal = hints["overlayEditRefusal"];
  return typeof refusal === "string"
    ? `; the overlay edit it cannot accept: ${refusal}`
    : "";
}

function productionTurnOnMismatch(flags: FlagChange[]): string {
  const turned = flags.map((f) => `${f.flag} in ${f.environment}`).join(", ");
  const environments = [...new Set(flags.map((f) => f.environment))].join(", ");
  return `feature-flagged, but the diff turns on ${turned}, and ${environments} is a production environment: declare activation. Its activation is a change of its own, with Safety pattern: activation, and the turn-on needs a recorded verification outcome`;
}

function undeclaredAppFlagsMismatch(flags: UndeclaredAppFlag[]): string {
  const turned = flags.map((f) => `${f.flag} in ${f.environment}`).join(", ");
  const files = [...new Set(flags.map((f) => f.file))].join(", ");
  const pronoun = flags.length === 1 ? "it" : "them";
  return `feature-flagged, but the diff turns on ${turned}, and no file declares ${pronoun}. The tool looked in ${files}. Declare each flag in that file with the value off in one change, then turn it on in a later change with its activation entry`;
}

const MISMATCH: Record<Pattern, (hints: Hints) => string | undefined> = {
  activation: activationMismatch,
  none: noneMismatch,
  "no-behaviour-change": (h) =>
    h["noBehaviouralDiff"] === true
      ? undefined
      : `no-behaviour-change, but the diff changes behaviour in: ${(h["behaviouralPaths"] as string[]).join(", ")}`,
  "feature-flagged": (h) => {
    if (h["flagPresentAndOff"] === true) {
      return undefined;
    }
    const production = h["productionTurnOns"] as FlagChange[] | undefined;
    if (production !== undefined && production.length > 0) {
      return productionTurnOnMismatch(production);
    }
    const undeclared = h["undeclaredAppFlags"] as
      UndeclaredAppFlag[] | undefined;
    return undeclared === undefined || undeclared.length === 0
      ? `feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay${overlayEditSuffix(h)}`
      : undeclaredAppFlagsMismatch(undeclared);
  },
  "dark-launched": (h) => {
    if (h["flagOnlyInLocal"] === true) {
      return undefined;
    }
    const flags = (h["flags"] as FlagChange[] | undefined) ?? [];
    const outside = flags.filter((f) => f.value && f.environment !== "local");
    return outside.length > 0
      ? `dark-launched, but the diff turns on ${outside.map((f) => `${f.flag} in ${f.environment}`).join(", ")}: a flag turned on outside local is an activation: declare Safety pattern: activation, and it turns on through harness flag activate`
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
  activation: ["the linked run record shows the idea's expected result"],
  none: ["no safety pattern declared; revertable fix proven by its test"],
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

export function assess(
  pattern: Pattern,
  hints: Hints,
  files: readonly ChangedFile[],
  expandProven = false,
  identityProven: ProvenPaths = NONE_PROVEN,
): Assessment {
  const excused = expandProven && pattern === "expand-contract";
  const effective = afterIdentity(pattern, hints, identityProven);
  const found = excused ? undefined : MISMATCH[pattern](effective);
  const gates = pattern === "feature-flagged" ? upstreamGatesOf(effective) : [];
  const held = found !== undefined && gates.length > 0;
  const enforced = effective["upstreamMode"] === "enforce";
  const mismatch = held && enforced ? undefined : found;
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
    ...upstreamReportOf(held, enforced, gates),
  };
}
