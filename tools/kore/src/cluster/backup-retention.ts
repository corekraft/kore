import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

const BACKUP_NAME =
  /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(?:sql|snap)\.age$/;

const DAY_PARTITION = /\/date=\d{4}-\d{2}-\d{2}$/;

interface DumpEntry {
  key: string;
  stamp: string;
  full: boolean;
}

function groupsOf(keys: readonly string[]): Map<string, DumpEntry[]> {
  const present = new Set(keys);
  const groups = new Map<string, DumpEntry[]>();
  for (const key of keys) {
    const slash = key.lastIndexOf("/");
    const match = BACKUP_NAME.exec(key.slice(slash + 1));
    if (slash === -1 || match === null) {
      continue;
    }
    const prefix = key.slice(0, slash).replace(DAY_PARTITION, "");
    const group = groups.get(prefix) ?? [];
    group.push({
      key,
      stamp: match[1]!,
      full:
        present.has(`${key}${MANIFEST_SUFFIX}`) &&
        present.has(`${key}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`),
    });
    groups.set(prefix, group);
  }
  return groups;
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
    if (oldestKept === undefined) {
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

export function retentionReason(keys: readonly string[]): string | undefined {
  const missing = [...groupsOf(keys).entries()]
    .filter(([, group]) => !group.some((entry) => entry.full))
    .map(([prefix]) => prefix)
    .sort();
  if (missing.length === 0) {
    return undefined;
  }
  const groups = missing.length === 1 ? "that group" : "those groups";
  return `no full set of dump, manifest and signature exists under ${missing.join(", ")}: nothing in ${groups} was selected; a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature, then rerun kore backup prune`;
}
