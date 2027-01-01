import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

const BACKUP_NAME = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(sql|snap)\.age$/;

const DAY_PARTITION = /\/date=\d{4}-\d{2}-\d{2}$/;

type BackupKind = "dump" | "snapshot";

interface BackupEntry {
  key: string;
  prefix: string;
  kind: BackupKind;
  stamp: string;
  full: boolean;
}

interface ShortGroup {
  kind: BackupKind;
  prefix: string;
  full: number;
}

function kindOf(extension: string): BackupKind {
  return extension === "snap" ? "snapshot" : "dump";
}

function isFullSet(
  kind: BackupKind,
  key: string,
  present: ReadonlySet<string>,
): boolean {
  const manifest = `${key}${MANIFEST_SUFFIX}`;
  if (!present.has(manifest)) {
    return false;
  }
  return kind === "snapshot" || present.has(`${manifest}${SIGNATURE_SUFFIX}`);
}

function groupsOf(keys: readonly string[]): Map<string, BackupEntry[]> {
  const present = new Set(keys);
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
    group.push({
      key,
      prefix,
      kind,
      stamp: match[1]!,
      full: isFullSet(kind, key, present),
    });
    groups.set(groupKey, group);
  }
  return groups;
}

function shortGroupsOf(keys: readonly string[], keep: number): ShortGroup[] {
  return [...groupsOf(keys).values()]
    .map((group) => ({
      kind: group[0]!.kind,
      prefix: group[0]!.prefix,
      full: group.filter((entry) => entry.full).length,
    }))
    .filter((group) => group.full < keep);
}

export function prunableBackups(
  keys: readonly string[],
  keep: number,
): string[] {
  const selected: string[] = [];
  for (const group of groupsOf(keys).values()) {
    group.sort((a, b) => b.stamp.localeCompare(a.stamp));
    const full = group.filter((entry) => entry.full);
    const kept = full.slice(0, keep);
    const oldestKept = kept.at(-1);
    if (oldestKept === undefined || kept.length < keep) {
      continue;
    }
    const keptKeys = new Set(kept.map((entry) => entry.key));
    for (const entry of group) {
      if (entry.full) {
        if (!keptKeys.has(entry.key)) {
          selected.push(entry.key);
        }
      } else if (entry.stamp < oldestKept.stamp) {
        selected.push(entry.key);
      }
    }
  }
  return selected.sort();
}

function fullSetRule(kind: BackupKind): string {
  if (kind === "snapshot") {
    return "a snapshot counts only as a full set, so check that the snapshot job uploads its manifest beside the snapshot";
  }
  return "a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature";
}

function missingSetClause(kind: BackupKind, prefixes: string[]): string {
  const groups = prefixes.length === 1 ? "that group" : "those groups";
  const under = prefixes.join(", ");
  if (kind === "snapshot") {
    return `no full set of snapshot and manifest exists under ${under}: nothing in ${groups} was selected; ${fullSetRule(kind)}`;
  }
  return `no full set of dump, manifest and signature exists under ${under}: nothing in ${groups} was selected; ${fullSetRule(kind)}`;
}

function partialSetClause(
  kind: BackupKind,
  prefix: string,
  full: number,
  keep: number,
): string {
  return `only ${full} of ${keep} full sets exist under ${prefix}: nothing in that group was selected; ${fullSetRule(kind)}`;
}

export function retentionReason(
  keys: readonly string[],
  keep: number,
): string | undefined {
  const short = shortGroupsOf(keys, keep);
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

export {
  retentionPlan,
  type RetentionCheck,
  type RetentionPlan,
  type UnverifiedSet,
} from "./backup-retention-verify.js";
