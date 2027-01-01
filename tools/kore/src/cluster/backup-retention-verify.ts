import { parseBackupObject } from "./backup-layout.js";
import { parseBackupManifest } from "./backup-manifest.js";
import {
  groupsOf,
  planSnapshots,
  retentionReasonFrom,
  shortSetFailure,
  type BackupEntry,
  type ShortGroup,
  type UnverifiedSet,
} from "./backup-retention-shared.js";
import { backupSigningKeys } from "./backup-signing-keys.js";
import {
  verifySignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";
import { assertManifestDescribes } from "./restore-target-checks.js";

export interface RetentionCheck {
  environment: string;
  signingKeys?: SigningKeyList | undefined;
  read: (key: string) => Promise<string>;
}

export interface RetentionPlan {
  selected: string[];
  unverified: UnverifiedSet[];
  reason?: string;
}

export class RetentionRefusedError extends Error {
  constructor(
    message: string,
    readonly selected: string[],
  ) {
    super(message);
    this.name = "RetentionRefusedError";
  }
}

type CheckedRetention = RetentionCheck & { signingKeys: SigningKeyList };

interface GroupPlan {
  selected: string[];
  unverified: UnverifiedSet[];
  short?: ShortGroup;
  failure?: string;
}

interface GroupPlans {
  selected: string[];
  unverified: UnverifiedSet[];
  short: ShortGroup[];
  failures: string[];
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

function isComplete(entry: BackupEntry, present: ReadonlySet<string>): boolean {
  const manifest = `${entry.key}${MANIFEST_SUFFIX}`;
  return present.has(manifest) && present.has(`${manifest}${SIGNATURE_SUFFIX}`);
}

async function verifyEntry(
  entry: BackupEntry,
  check: CheckedRetention,
): Promise<string | undefined> {
  const manifestKey = `${entry.key}${MANIFEST_SUFFIX}`;
  const signatureKey = `${manifestKey}${SIGNATURE_SUFFIX}`;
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

async function planDumpGroup(
  entries: readonly BackupEntry[],
  keep: number,
  present: ReadonlySet<string>,
  check: CheckedRetention,
): Promise<GroupPlan> {
  const verified: BackupEntry[] = [];
  const incomplete: BackupEntry[] = [];
  const unverified: UnverifiedSet[] = [];
  for (const entry of entries) {
    if (!isComplete(entry, present)) {
      incomplete.push(entry);
      continue;
    }
    const reason = await verifyEntry(entry, check);
    if (reason === undefined) {
      verified.push(entry);
    } else {
      unverified.push({ key: entry.key, reason });
    }
  }
  verified.sort((a, b) => b.stamp.localeCompare(a.stamp));
  const prefix = entries[0]!.prefix;
  if (verified.length < keep) {
    if (unverified.length > 0) {
      return {
        selected: [],
        unverified,
        failure: shortSetFailure({
          kind: "dump",
          prefix,
          verified: verified.length,
          keep,
          unverified,
          environment: check.environment,
        }),
      };
    }
    return {
      selected: [],
      unverified,
      short: { kind: "dump", prefix, full: verified.length },
    };
  }
  const kept = verified.slice(0, keep);
  const oldestKept = kept.at(-1)!;
  const keptKeys = new Set(kept.map((entry) => entry.key));
  const selected = [
    ...verified
      .filter((entry) => !keptKeys.has(entry.key))
      .map((entry) => entry.key),
    ...incomplete
      .filter((entry) => entry.stamp < oldestKept.stamp)
      .map((entry) => entry.key),
  ];
  return { selected, unverified };
}

async function planGroupFor(
  group: readonly BackupEntry[],
  keep: number,
  present: ReadonlySet<string>,
  check: CheckedRetention,
): Promise<GroupPlan> {
  if (group[0]!.kind === "snapshot") {
    const planned = planSnapshots(group, keep, present);
    return {
      selected: planned.selected,
      unverified: [],
      ...(planned.full < keep
        ? {
            short: {
              kind: "snapshot",
              prefix: group[0]!.prefix,
              full: planned.full,
            },
          }
        : {}),
    };
  }
  return await planDumpGroup(group, keep, present, check);
}

async function planAllGroups(
  groups: Map<string, BackupEntry[]>,
  keep: number,
  present: ReadonlySet<string>,
  check: CheckedRetention,
): Promise<GroupPlans> {
  const selected: string[] = [];
  const unverified: UnverifiedSet[] = [];
  const short: ShortGroup[] = [];
  const failures: string[] = [];
  for (const group of groups.values()) {
    const planned = await planGroupFor(group, keep, present, check);
    selected.push(...planned.selected);
    unverified.push(...planned.unverified);
    if (planned.short !== undefined) {
      short.push(planned.short);
    }
    if (planned.failure !== undefined) {
      failures.push(planned.failure);
    }
  }
  return { selected, unverified, short, failures };
}

export async function retentionPlan(
  keys: readonly string[],
  keep: number,
  check: RetentionCheck,
): Promise<RetentionPlan> {
  const effective = checkedFor(check);
  const groups = groupsOf(keys);
  const hasDumps = [...groups.values()].some(
    (group) => group[0]!.kind === "dump",
  );
  if (hasDumps) {
    requireSigningKey(effective);
  }
  const present = new Set(keys);
  const { selected, unverified, short, failures } = await planAllGroups(
    groups,
    keep,
    present,
    effective,
  );
  selected.sort();
  const reason = retentionReasonFrom(short, keep);
  if (failures.length > 0) {
    const failureText = failures.join("; ");
    const remainingUnverified = unverified.filter(
      (item) => !failureText.includes(item.key),
    );
    const details = [...failures];
    if (remainingUnverified.length > 0) {
      details.push(
        `unverified sets: ${remainingUnverified
          .map((item) => item.key)
          .join("; ")}`,
      );
    }
    if (reason !== undefined) {
      details.push(reason);
    }
    throw new RetentionRefusedError(details.join("; "), selected);
  }
  return {
    selected,
    unverified,
    ...(reason === undefined ? {} : { reason }),
  };
}
