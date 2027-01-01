import { parseBackupObject } from "./backup-layout.js";
import { parseBackupManifest } from "./backup-manifest.js";
import { backupSigningKeys } from "./backup-signing-keys.js";
import {
  verifySignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";
import { assertManifestDescribes } from "./restore-target-checks.js";

const BACKUP_NAME = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(sql|snap)\.age$/;

const DAY_PARTITION = /\/date=\d{4}-\d{2}-\d{2}$/;

type BackupKind = "dump" | "snapshot";

interface BackupEntry {
  key: string;
  prefix: string;
  kind: BackupKind;
  stamp: string;
}

export interface RetentionCheck {
  environment: string;
  signingKeys?: SigningKeyList | undefined;
  read: (key: string) => Promise<string>;
}

export interface UnverifiedSet {
  key: string;
  reason: string;
}

export interface RetentionPlan {
  selected: string[];
  unverified: UnverifiedSet[];
  reason?: string;
}

type CheckedRetention = RetentionCheck & { signingKeys: SigningKeyList };

function kindOf(extension: string): BackupKind {
  return extension === "snap" ? "snapshot" : "dump";
}

function groupsOf(keys: readonly string[]): Map<string, BackupEntry[]> {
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

function fullSetRule(kind: BackupKind): string {
  if (kind === "snapshot") {
    return "a snapshot counts only as a full set, so check that the snapshot job uploads its manifest beside the snapshot";
  }
  return "a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature";
}

function checkedFor(check: RetentionCheck): CheckedRetention {
  return { ...check, signingKeys: check.signingKeys ?? backupSigningKeys };
}

function requireSigningKey(check: CheckedRetention): void {
  if ((check.signingKeys[check.environment] ?? []).length > 0) {
    return;
  }
  throw new Error(
    `no public key is listed for ${check.environment}, so backup prune cannot verify any set and nothing was deleted; add the backup signing public key to the list of ${check.environment} in tools/kore/src/cluster/backup-signing-keys.ts, then rerun kore backup prune --environment ${check.environment}`,
  );
}

async function readObject(check: RetentionCheck, key: string) {
  try {
    return await check.read(key);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `backup prune could not read ${key}: ${reason}; nothing was deleted. Check that the read credential may read objects under ${check.environment}/ and the endpoint is right, then rerun kore backup prune --environment ${check.environment}`,
    );
  }
}

async function verifyEntry(
  entry: BackupEntry,
  present: ReadonlySet<string>,
  check: CheckedRetention,
): Promise<string | undefined> {
  const manifestKey = `${entry.key}${MANIFEST_SUFFIX}`;
  const signatureKey = `${manifestKey}${SIGNATURE_SUFFIX}`;
  if (!present.has(manifestKey)) {
    return `the manifest ${manifestKey} is missing`;
  }
  if (!present.has(signatureKey)) {
    return `the signature ${signatureKey} is missing`;
  }
  const bytes = await readObject(check, manifestKey);
  const signature = await readObject(check, signatureKey);
  try {
    const manifest = parseBackupManifest(bytes, manifestKey);
    verifySignedManifest(
      { key: manifestKey, bytes, signature },
      check.environment,
      check.signingKeys,
    );
    assertManifestDescribes(
      manifest,
      parseBackupObject(entry.key, check.environment),
    );
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function shortGroupError(
  entry: BackupEntry,
  verified: number,
  keep: number,
  unverified: readonly UnverifiedSet[],
  environment: string,
): Error {
  const details =
    unverified.length === 0
      ? ""
      : `; unverified sets: ${unverified
          .map((item) => `${item.key} (${item.reason})`)
          .join("; ")}`;
  return new Error(
    `only ${verified} of ${keep} required sets verify under ${entry.prefix}: nothing in that group was deleted${details}; ${fullSetRule(entry.kind)}. Check the signing key list of ${environment} in tools/kore/src/cluster/backup-signing-keys.ts, then rerun kore backup prune --environment ${environment}`,
  );
}

async function planGroup(
  entries: readonly BackupEntry[],
  keep: number,
  present: ReadonlySet<string>,
  check: CheckedRetention,
): Promise<RetentionPlan> {
  const checked: { entry: BackupEntry; reason: string | undefined }[] = [];
  for (const entry of entries) {
    checked.push({ entry, reason: await verifyEntry(entry, present, check) });
  }
  const unverified = checked.flatMap(({ entry, reason }) =>
    reason === undefined ? [] : [{ key: entry.key, reason }],
  );
  const verified = checked
    .filter(({ reason }) => reason === undefined)
    .map(({ entry }) => entry)
    .sort((a, b) => b.stamp.localeCompare(a.stamp));
  if (verified.length < keep) {
    throw shortGroupError(
      entries[0]!,
      verified.length,
      keep,
      unverified,
      check.environment,
    );
  }
  const kept = new Set(verified.slice(0, keep).map((entry) => entry.key));
  return {
    selected: verified
      .filter((entry) => !kept.has(entry.key))
      .map((entry) => entry.key),
    unverified,
  };
}

function snapshotClause(
  entry: BackupEntry,
  full: number,
  keep: number,
): string {
  if (full === 0) {
    return `no full set of snapshot and manifest exists under ${entry.prefix}: nothing in that group was selected; ${fullSetRule("snapshot")}`;
  }
  return `only ${full} of ${keep} full sets exist under ${entry.prefix}: nothing in that group was selected; ${fullSetRule("snapshot")}`;
}

function planSnapshots(
  entries: readonly BackupEntry[],
  keep: number,
  present: ReadonlySet<string>,
): { selected: string[]; clause?: string } {
  const sorted = [...entries].sort((a, b) => b.stamp.localeCompare(a.stamp));
  const full = sorted.filter((entry) =>
    present.has(`${entry.key}${MANIFEST_SUFFIX}`),
  );
  if (full.length < keep) {
    return {
      selected: [],
      clause: snapshotClause(entries[0]!, full.length, keep),
    };
  }
  const kept = full.slice(0, keep);
  const oldestKept = kept.at(-1);
  if (oldestKept === undefined) {
    return { selected: [] };
  }
  const keptKeys = new Set(kept.map((entry) => entry.key));
  const selected: string[] = [];
  for (const entry of sorted) {
    const isFull = present.has(`${entry.key}${MANIFEST_SUFFIX}`);
    if (isFull) {
      if (!keptKeys.has(entry.key)) {
        selected.push(entry.key);
      }
    } else if (entry.stamp < oldestKept.stamp) {
      selected.push(entry.key);
    }
  }
  return { selected };
}

export async function retentionPlan(
  keys: readonly string[],
  keep: number,
  check: RetentionCheck,
): Promise<RetentionPlan> {
  const effective = checkedFor(check);
  requireSigningKey(effective);
  const present = new Set(keys);
  const selected: string[] = [];
  const unverified: UnverifiedSet[] = [];
  const clauses: { prefix: string; clause: string }[] = [];
  for (const group of groupsOf(keys).values()) {
    if (group[0]!.kind === "snapshot") {
      const planned = planSnapshots(group, keep, present);
      selected.push(...planned.selected);
      if (planned.clause !== undefined) {
        clauses.push({ prefix: group[0]!.prefix, clause: planned.clause });
      }
      continue;
    }
    const planned = await planGroup(group, keep, present, effective);
    selected.push(...planned.selected);
    unverified.push(...planned.unverified);
  }
  const ordered = clauses.sort((a, b) => (a.prefix < b.prefix ? -1 : 1));
  const reason =
    ordered.length === 0
      ? undefined
      : `${ordered.map((item) => item.clause).join("; ")}, then rerun kore backup prune`;
  return {
    selected: selected.sort(),
    unverified,
    ...(reason === undefined ? {} : { reason }),
  };
}
