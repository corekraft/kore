import {
  FLAG_MANIFEST,
  LOCAL_ENVIRONMENT,
  type ManifestEntry,
} from "../flag/index.js";
import type { ChangedFile } from "./diff.js";

export const RULE_FLAG = "flag-retire-local";
export const LOCAL_OVERLAY = "infra/environments/local/environment.yaml";

export type Outcome = "proven" | "unrecorded" | "elsewhere" | "unconfirmed";

export type RetirementMode = "removed" | "marked";

export interface RetirementFacts {
  flag: string;
  mode: RetirementMode;
  ruleOn: boolean;
  onAtBase: boolean;
  entry: ManifestEntry | undefined;
  activated: boolean;
  outcome: Outcome;
  proofRefused?: readonly string[];
  expandStep: number | undefined;
  expandMerged: boolean;
  overlayAtHead: boolean;
}

const OVERLAY_KEY = /^\s*"([^"]+)"\s*:/;
const CATALOG_NAME = /"name"\s*:\s*"([^"]+)"/;
const RETIRED_MARK = /"retired"\s*:\s*true/;
const OBJECT_BOUNDARY = /^\s*[{}]/;

function namesOn(
  file: ChangedFile | undefined,
  kind: "added" | "removed",
  key: RegExp,
): string[] {
  return (file?.trail ?? []).flatMap((line) => {
    const name = line.kind === kind ? key.exec(line.text)?.[1] : undefined;
    return name === undefined ? [] : [name];
  });
}

export function retiredFlagsOf(files: readonly ChangedFile[]): string[] {
  const overlay = files.find((f) => f.path === LOCAL_OVERLAY);
  const catalog = files.find((f) => f.path === FLAG_MANIFEST);
  const kept = new Set([
    ...namesOn(overlay, "added", OVERLAY_KEY),
    ...namesOn(catalog, "added", CATALOG_NAME),
  ]);
  const dropped = new Set(namesOn(catalog, "removed", CATALOG_NAME));
  return [...new Set(namesOn(overlay, "removed", OVERLAY_KEY))].filter(
    (name) => dropped.has(name) && !kept.has(name),
  );
}

const OVERLAY_VALUE = /:\s*(\w+)\s*,?\s*$/;

export function overlayOffFlagsOf(
  files: readonly ChangedFile[],
  names: readonly string[],
): string[] {
  const overlay = files.find((f) => f.path === LOCAL_OVERLAY);
  return names.filter((name) => {
    const lines = (overlay?.trail ?? []).filter(
      (line) => OVERLAY_KEY.exec(line.text)?.[1] === name,
    );
    const added = lines.filter((line) => line.kind === "added");
    if (added.length === 0) {
      return lines.some((line) => line.kind === "removed");
    }
    const value = OVERLAY_VALUE.exec(added[added.length - 1].text)?.[1];
    return value !== "true";
  });
}

export function markedFlagsOf(files: readonly ChangedFile[]): string[] {
  const catalog = files.find((f) => f.path === FLAG_MANIFEST);
  const marked = new Set<string>();
  const retiredAtBase = new Set<string>();
  let entry: string | undefined;
  for (const line of catalog?.trail ?? []) {
    if (line.start || OBJECT_BOUNDARY.test(line.text)) {
      entry = undefined;
    }
    entry = CATALOG_NAME.exec(line.text)?.[1] ?? entry;
    if (entry === undefined || !RETIRED_MARK.test(line.text)) {
      continue;
    }
    if (line.kind === "added") {
      marked.add(entry);
    }
    if (line.kind === "removed") {
      retiredAtBase.add(entry);
    }
  }
  return [...marked].filter((name) => !retiredAtBase.has(name));
}

function entryRefusals(flag: string, entry: ManifestEntry | undefined) {
  if (entry === undefined) {
    return [
      `${flag} has no entry in the flag catalog at the base, so there is nothing to retire; declare it in the catalog at the base first`,
    ];
  }
  if (entry.kind === "environment") {
    return [
      `${flag} is an environment flag, and an environment flag is a setting that does not retire; keep it as an environment setting`,
    ];
  }
  return entry.applies.includes(LOCAL_ENVIRONMENT) &&
    !entry.notApplicable.includes(LOCAL_ENVIRONMENT)
    ? []
    : [
        `${flag} does not apply to local, so the local rule does not retire it; it keeps the soak rule`,
      ];
}

function modeRefusals(facts: RetirementFacts): string[] {
  const { flag, entry, mode } = facts;
  if (entry === undefined) {
    return [];
  }
  if (mode === "marked") {
    if (entry.kind !== "harness") {
      return [
        `${flag} is not a harness flag, so a retired mark does not retire it; a feature flag retires by removing its local overlay entry and its catalog entry instead`,
      ];
    }
    return facts.overlayAtHead
      ? []
      : [
          `${flag} is not true in the local overlay at the head; a retired harness flag keeps its local overlay entry true, so restore "${flag}": true there`,
        ];
  }
  return entry.kind === "harness"
    ? [
        `${flag} is a harness flag, so it retires by marking its catalog entry retired, not by removing it; keep both entries and add "retired": true to the catalog entry`,
      ]
    : [];
}

const OUTCOME_REFUSAL: Record<
  Exclude<Outcome, "proven">,
  (flag: string) => string
> = {
  unrecorded: (flag) =>
    `no idea record at the head records an outcome for ${flag}; add its local outcome to an idea record in this pull request`,
  elsewhere: (flag) =>
    `the idea records at the head record an outcome for ${flag} only outside local; add its local outcome as well`,
  unconfirmed: (flag) =>
    `the local outcome for ${flag} at the head does not confirm it; a confirmed local verification is needed`,
};

function expandRefusals(facts: RetirementFacts): string[] {
  if (facts.expandStep === undefined) {
    return [
      "the PR names no expand step, so no merged expand PR shows the contract step; name the merged expand PR on an Expand step line",
    ];
  }
  return facts.expandMerged
    ? []
    : [
        "the expand step on the Expand step line is not merged; merge it, then rerun the precheck",
      ];
}

function outcomeRefusal(facts: RetirementFacts): string | undefined {
  if (facts.outcome === "proven") {
    return undefined;
  }
  const refused = facts.proofRefused ?? [];
  if (facts.outcome === "unconfirmed" && refused.length > 0) {
    return `the local outcome for ${facts.flag} is refused (${refused.join("; ")}), and precheck reads no chart lock, so it cannot confirm the retirement here; correct the outcome record, or record a local outcome that does not depend on the main chart lock`;
  }
  return OUTCOME_REFUSAL[facts.outcome](facts.flag);
}

export function unrelatedDropsOf(
  files: readonly ChangedFile[],
  retired: readonly string[],
): string[] {
  const catalog = files.find((f) => f.path === FLAG_MANIFEST);
  const kept = new Set(namesOn(catalog, "added", CATALOG_NAME));
  return [...new Set(namesOn(catalog, "removed", CATALOG_NAME))].filter(
    (name) => !retired.includes(name) && !kept.has(name),
  );
}

const ENVIRONMENT_OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

export function unrelatedOverlayDropsOf(
  files: readonly ChangedFile[],
  retired: readonly string[],
  catalog: readonly string[],
): string[] {
  const dropped = files
    .filter((f) => ENVIRONMENT_OVERLAY.test(f.path))
    .flatMap((overlay) => {
      const kept = new Set(namesOn(overlay, "added", OVERLAY_KEY));
      return namesOn(overlay, "removed", OVERLAY_KEY).filter(
        (name) => !kept.has(name),
      );
    });
  return [...new Set(dropped)].filter(
    (name) => catalog.includes(name) && !retired.includes(name),
  );
}

export function unrelatedMismatch(names: readonly string[]): string {
  return `expand-contract, but the diff also removes ${names.join(", ")} from the flag catalog or an environment overlay, and no retirement in this pull request covers ${names.length === 1 ? "it" : "them"}; retire each flag in its own contract step, or keep its catalog entry and overlay entry`;
}

export function retirementRefusals(facts: RetirementFacts): string[] {
  const { flag } = facts;
  return [
    facts.ruleOn
      ? undefined
      : `${RULE_FLAG} is off in the local overlay at the base, so no flag retires under it; turn it on in local and merge that first`,
    facts.onAtBase
      ? undefined
      : `${flag} is off in the local overlay at the base, so there is no behaviour in local to retire; retire only a flag that is on`,
    ...entryRefusals(flag, facts.entry),
    ...modeRefusals(facts),
    facts.activated
      ? undefined
      : `${flag} has no recorded activation in local, so the ledger holds no flag.activated for ${flag}@local; activate it in local with harness flag activate first`,
    outcomeRefusal(facts),
    ...expandRefusals(facts),
  ].filter((reason): reason is string => reason !== undefined);
}

export function retirementMismatch(
  refused: readonly { flag: string; reasons: readonly string[] }[],
): string {
  const parts = refused.map(
    ({ flag, reasons }) =>
      `the retirement of ${flag} is refused: ${reasons.join("; ")}`,
  );
  return `expand-contract, but ${parts.join("; ")}`;
}

export function outcomeOf(
  flag: string,
  proven: boolean,
  records: readonly ReadonlyMap<string, string>[],
): Outcome {
  if (proven) {
    return "proven";
  }
  const named = records.filter((fields) => fields.get("Flag") === flag);
  if (named.length === 0) {
    return "unrecorded";
  }
  return named.some((fields) => fields.get("Environment") === LOCAL_ENVIRONMENT)
    ? "unconfirmed"
    : "elsewhere";
}
