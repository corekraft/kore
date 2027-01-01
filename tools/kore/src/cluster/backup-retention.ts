import { MANIFEST_SUFFIX } from "./export-manifest.js";
import {
  groupsOf,
  planSnapshots,
  retentionReasonFrom,
  type ShortGroup,
} from "./backup-retention-shared.js";

export type {
  BackupEntry,
  BackupKind,
  ShortGroup,
  UnverifiedSet,
} from "./backup-retention-shared.js";
export {
  fullSetRule,
  groupsOf,
  kindOf,
  missingSetClause,
  partialSetClause,
  planSnapshots,
  retentionReasonFrom,
  shortSetFailure,
} from "./backup-retention-shared.js";

export function prunableBackups(
  keys: readonly string[],
  keep: number,
): string[] {
  const present = new Set(keys);
  const selected: string[] = [];
  for (const group of groupsOf(keys).values()) {
    if (group[0]!.kind !== "snapshot") {
      continue;
    }
    selected.push(...planSnapshots(group, keep, present).selected);
  }
  return selected.sort();
}

export function retentionReason(
  keys: readonly string[],
  keep: number,
): string | undefined {
  const present = new Set(keys);
  const short: ShortGroup[] = [];
  for (const group of groupsOf(keys).values()) {
    if (group[0]!.kind !== "snapshot") {
      continue;
    }
    const full = group.filter((entry) =>
      present.has(`${entry.key}${MANIFEST_SUFFIX}`),
    ).length;
    if (full < keep) {
      short.push({ kind: "snapshot", prefix: group[0]!.prefix, full });
    }
  }
  return retentionReasonFrom(short, keep);
}

export {
  retentionPlan,
  RetentionRefusedError,
  type RetentionCheck,
  type RetentionPlan,
} from "./backup-retention-verify.js";
