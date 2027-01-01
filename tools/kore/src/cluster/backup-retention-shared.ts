import { MANIFEST_SUFFIX } from "./export-manifest.js";

const BACKUP_NAME = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(sql|snap)\.age$/;

const DAY_PARTITION = /\/date=\d{4}-\d{2}-\d{2}$/;

export type BackupKind = "dump" | "snapshot";

export interface BackupEntry {
  key: string;
  prefix: string;
  kind: BackupKind;
  stamp: string;
}

export interface ShortGroup {
  kind: BackupKind;
  prefix: string;
  full: number;
}

export interface UnverifiedSet {
  key: string;
  reason: string;
}

export interface ShortSetFailureInput {
  kind: BackupKind;
  prefix: string;
  verified: number;
  keep: number;
  unverified: readonly UnverifiedSet[];
  environment: string;
}

export function kindOf(extension: string): BackupKind {
  return extension === "snap" ? "snapshot" : "dump";
}

export function groupsOf(keys: readonly string[]): Map<string, BackupEntry[]> {
  const groups = new Map<string, BackupEntry[]>();
  for (const key of keys) {
    const slash = key.lastIndexOf("/");
    const match = BACKUP_NAME.exec(key.slice(slash + 1));
    if (slash === -1 || match === null) {
      continue;
    }
    const prefix = key.slice(0, slash).replace(DAY_PARTITION, "");
    const kind = kindOf(match[2]!);
    const groupKey = `${kind} ${prefix}`;
    const group = groups.get(groupKey) ?? [];
    group.push({ key, prefix, kind, stamp: match[1]! });
    groups.set(groupKey, group);
  }
  return groups;
}

export function fullSetRule(kind: BackupKind): string {
  if (kind === "snapshot") {
    return "a snapshot counts only as a full set, so check that the snapshot job uploads its manifest beside the snapshot";
  }
  return "a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature";
}

export function missingSetClause(kind: BackupKind, prefixes: string[]): string {
  const groups = prefixes.length === 1 ? "that group" : "those groups";
  const under = prefixes.join(", ");
  if (kind === "snapshot") {
    return `no full set of snapshot and manifest exists under ${under}: nothing in ${groups} was selected; ${fullSetRule(kind)}`;
  }
  return `no full set of dump, manifest and signature exists under ${under}: nothing in ${groups} was selected; ${fullSetRule(kind)}`;
}

export function partialSetClause(
  kind: BackupKind,
  prefix: string,
  full: number,
  keep: number,
): string {
  return `only ${full} of ${keep} full sets exist under ${prefix}: nothing in that group was selected; ${fullSetRule(kind)}`;
}

export function shortSetFailure(input: ShortSetFailureInput): string {
  const { kind, prefix, verified, keep, unverified, environment } = input;
  const details =
    unverified.length === 0
      ? ""
      : `; unverified sets: ${unverified
          .map((item) => `${item.key} (${item.reason})`)
          .join("; ")}`;
  return `only ${verified} of ${keep} required sets verify under ${prefix}: nothing in that group was deleted${details}; ${fullSetRule(kind)}. Check the signing key list of ${environment} in tools/kore/src/cluster/backup-signing-keys.ts, then rerun kore backup prune --environment ${environment}`;
}

export function retentionReasonFrom(
  short: readonly ShortGroup[],
  keep: number,
): string | undefined {
  if (short.length === 0) {
    return undefined;
  }
  const clauses: string[] = [];
  for (const kind of ["dump", "snapshot"] as const) {
    const ofKind = short
      .filter((group) => group.kind === kind)
      .sort((a, b) => (a.prefix < b.prefix ? -1 : 1));
    const missing = ofKind
      .filter((group) => group.full === 0)
      .map((group) => group.prefix);
    if (missing.length > 0) {
      clauses.push(missingSetClause(kind, missing));
    }
    for (const group of ofKind) {
      if (group.full > 0) {
        clauses.push(partialSetClause(kind, group.prefix, group.full, keep));
      }
    }
  }
  return `${clauses.join("; ")}, then rerun kore backup prune`;
}

export function planSnapshots(
  entries: readonly BackupEntry[],
  keep: number,
  present: ReadonlySet<string>,
): { selected: string[]; full: number } {
  const sorted = [...entries].sort((a, b) => b.stamp.localeCompare(a.stamp));
  const isFull = (entry: BackupEntry): boolean =>
    present.has(`${entry.key}${MANIFEST_SUFFIX}`);
  const full = sorted.filter(isFull);
  if (full.length < keep) {
    return { selected: [], full: full.length };
  }
  const kept = full.slice(0, keep);
  const oldestKept = kept.at(-1);
  if (oldestKept === undefined) {
    return { selected: [], full: full.length };
  }
  const keptKeys = new Set(kept.map((entry) => entry.key));
  const selected: string[] = [];
  for (const entry of sorted) {
    if (isFull(entry)) {
      if (!keptKeys.has(entry.key)) {
        selected.push(entry.key);
      }
    } else if (entry.stamp < oldestKept.stamp) {
      selected.push(entry.key);
    }
  }
  return { selected, full: full.length };
}
