import type { ManifestEntry } from "./manifest.js";
import type { Proof } from "./proof.js";

export type ProofState = Proof["source"] | "measurement" | "none";

export interface FlagRow {
  flag: string;
  kind: "feature" | "environment";
  on: boolean;
  proof: ProofState;
  waitsOn: string[];
}

export interface ExcludedFlag {
  flag: string;
  status: "not applicable" | "pending" | "harness" | "staged";
  reason: string;
}

export interface ProgressReport {
  environment: string;
  path: string;
  production: boolean;
  environmentFlags: FlagRow[];
  features: FlagRow[];
  excluded: ExcludedFlag[];
  everyApplicableFlagOn: boolean;
  next: { flag: string; kind: "feature" | "environment" } | null;
}

export interface ProgressInput {
  environment: string;
  path: string;
  production: boolean;
  manifest: readonly ManifestEntry[];
  features: Readonly<Record<string, boolean>>;
  proofs: ReadonlyMap<string, Proof>;
  measures: (flag: string) => boolean;
}

const PENDING_REASON = "its naming decision has not landed (ADR 0148)";
const HARNESS_REASON = "only the local harness reads a harness flag (ADR 0148)";
const STAGED_REASON = "the progress report has no row for a staged flag yet";

function classify(
  entry: ManifestEntry,
  environment: string,
): { row: "feature" | "environment" } | ExcludedFlag | undefined {
  if (!entry.applies.includes(environment) || entry.retired === true) {
    return undefined;
  }
  if (entry.notApplicable.includes(environment)) {
    return {
      flag: entry.name,
      status: "not applicable",
      reason: entry.reason ?? "",
    };
  }
  if (entry.pending) {
    return { flag: entry.name, status: "pending", reason: PENDING_REASON };
  }
  if (entry.kind === "harness") {
    return { flag: entry.name, status: "harness", reason: HARNESS_REASON };
  }
  if (entry.kind === "staged") {
    return { flag: entry.name, status: "staged", reason: STAGED_REASON };
  }
  return { row: entry.kind };
}

export function progressOf(input: ProgressInput): ProgressReport {
  const { environment, manifest, features, proofs, measures } = input;
  const on = (flag: string) => features[flag] === true;
  const excluded: ExcludedFlag[] = [];
  const rows: FlagRow[] = [];
  for (const entry of manifest) {
    const found = classify(entry, environment);
    if (found === undefined) {
      continue;
    }
    if (!("row" in found)) {
      excluded.push(found);
      continue;
    }
    rows.push({
      flag: entry.name,
      kind: found.row,
      on: on(entry.name),
      proof:
        proofs.get(entry.name)?.source ??
        (on(entry.name) && measures(entry.name) ? "measurement" : "none"),
      waitsOn: entry.requires.filter((required) => !on(required)),
    });
  }
  const environmentFlags = rows.filter((row) => row.kind === "environment");
  const featureRows = rows.filter((row) => row.kind === "feature");
  const next = [...environmentFlags, ...featureRows].find(
    (row) => row.proof !== "live-run" && row.waitsOn.length === 0,
  );
  return {
    environment,
    path: input.path,
    production: input.production,
    environmentFlags,
    features: featureRows,
    excluded,
    everyApplicableFlagOn:
      featureRows.length > 0 && featureRows.every((row) => row.on),
    next: next === undefined ? null : { flag: next.flag, kind: next.kind },
  };
}
