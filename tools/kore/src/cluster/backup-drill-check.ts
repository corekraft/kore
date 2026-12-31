import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup, DecryptRefusedError } from "./backup-restore.js";
import type { SigningKeyList } from "./backup-signature.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

const BACKUP_SUFFIX = ".sql.age";

export class DrillCheckError extends Error {}

export class RestoreFailedError extends Error {}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type FailureClass = new (message?: string) => Error;

async function refuseWhen<T>(
  failure: FailureClass,
  attempt: () => T | Promise<T>,
): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (error instanceof failure) {
      throw new DrillCheckError(messageOf(error), { cause: error });
    }
    throw error;
  }
}

export interface CanaryRow {
  id: number;
  label: string;
}

export const canaryRows: readonly CanaryRow[] = [
  { id: 1, label: "alpha" },
  { id: 2, label: "bravo" },
  { id: 3, label: "charlie" },
];

export interface AuditGrant {
  grantee: string;
  privilege: string;
}

export interface AuditSnapshot {
  rows: readonly CanaryRow[];
  triggers: readonly string[];
  grants: readonly AuditGrant[];
}

export interface RestoredDatabase {
  rows: readonly CanaryRow[];
  audit: AuditSnapshot;
}

export const auditTable = "canary_audit";
export const auditTrigger = "canary_audit_append_only";
export const auditGrant: AuditGrant = {
  grantee: "canary_auditor",
  privilege: "SELECT",
};
export const auditRows: readonly CanaryRow[] = [
  { id: 1, label: "created" },
  { id: 2, label: "approved" },
  { id: 3, label: "closed" },
];
export const expectedAudit: AuditSnapshot = {
  rows: auditRows,
  triggers: [auditTrigger],
  grants: [auditGrant],
};

export const dumpInterval = "daily";
export const lossWindow = `A restore loses the rows written after the last dump. The loss window is the dump interval, which is ${dumpInterval}.`;

export interface WeeklyDrillJob {
  environment: string;
  namespace: string;
  cluster: string;
  database: string;
  drillRecipient: string;
}

export interface CanaryCheckDeps {
  list: (prefix: string) => Promise<string[]>;
  get: (key: string) => Promise<string>;
  serverMajor: () => Promise<number>;
  decrypt: (armored: string) => Promise<string>;
  restore: (plaintext: string) => Promise<RestoredDatabase>;
  signingKeys?: SigningKeyList;
}

function canaryPrefix(job: WeeklyDrillJob): string {
  return `${job.environment}/${job.namespace}/${job.cluster}/${job.database}/`;
}

function newestCanaryKey(keys: readonly string[], prefix: string): string {
  const newest = keys
    .filter((key) => key.startsWith(prefix) && key.endsWith(BACKUP_SUFFIX))
    .sort()
    .at(-1);
  if (newest === undefined) {
    throw new DrillCheckError(
      `no canary backup under ${prefix}: the weekly canary backup has not been written, so check that the daily backup job ran with the canary database listed; nothing was decrypted`,
    );
  }
  return newest;
}

function assertCanaryManifest(
  manifest: BackupManifest,
  key: string,
  job: WeeklyDrillJob,
): void {
  const { contents } = manifest;
  if (
    contents.database !== job.database ||
    contents.cluster !== job.cluster ||
    contents.namespace !== job.namespace
  ) {
    throw new DrillCheckError(
      `the backup ${key} is not of the canary database ${job.namespace}/${job.cluster}/${job.database}: its manifest names ${contents.namespace}/${contents.cluster}/${contents.database}; move the object out of the canary prefix, or correct the canary entry in the daily backup job, and nothing was decrypted`,
    );
  }
  if (!manifest.recipients.includes(job.drillRecipient)) {
    throw new DrillCheckError(
      `the backup ${key} is not a canary backup: its manifest does not name the drill-only recipient, so the weekly drill cannot tell it from a real-data backup; check that the daily backup job's canary entry and the weekly drill use the same drill-only recipient, then run a new backup; move the object out of ${job.database}'s canary prefix only if it did not come from that job, and nothing was decrypted`,
    );
  }
}

function assertRowsMatch(rows: readonly CanaryRow[], database: string): void {
  if (JSON.stringify(rows) === JSON.stringify(canaryRows)) {
    return;
  }
  throw new DrillCheckError(
    `the restored rows of ${database} differ from the fixed canary rows: ${rows.length} read, ${canaryRows.length} expected, and the rows read were ${JSON.stringify(rows)}; check that ${database} still holds its fixed rows, then run the drill again`,
  );
}

function listed(values: readonly string[]): string {
  return values.length === 0 ? "none" : values.join(", ");
}

function assertAuditFixture(audit: AuditSnapshot, database: string): void {
  const kept = new Set(audit.rows.map((row) => `${row.id}:${row.label}`));
  const lost = auditRows.filter((row) => !kept.has(`${row.id}:${row.label}`));
  if (lost.length > 0) {
    const names = lost.map((row) => `${row.id} ("${row.label}")`).join(", ");
    const one = lost.length === 1;
    throw new DrillCheckError(
      `the audit ${one ? "row" : "rows"} ${names} of ${auditTable} in ${database} ${one ? "is" : "are"} missing after the restore: the restored database keeps ${audit.rows.length} of ${auditRows.length} audit rows; check that the dump of ${database} holds the fixture rows of ${auditTable}, then run the drill again`,
    );
  }
  if (!audit.triggers.includes(auditTrigger)) {
    throw new DrillCheckError(
      `the append-only trigger ${auditTrigger} on ${auditTable} is missing after the restore: the restored database has the triggers ${listed(audit.triggers)} on it, so an update or a delete of an audit row would not be refused; check that the dump of ${database} keeps the trigger on ${auditTable}, then run the drill again`,
    );
  }
  const granted = audit.grants.some(
    (grant) =>
      grant.grantee === auditGrant.grantee &&
      grant.privilege === auditGrant.privilege,
  );
  if (!granted) {
    const held = audit.grants.map(
      (grant) => `${grant.privilege} to ${grant.grantee}`,
    );
    throw new DrillCheckError(
      `the grant of ${auditGrant.privilege} on ${auditTable} to ${auditGrant.grantee} is missing after the restore: the restored database grants ${listed(held)} on it; check that the dump of ${database} keeps the grant, then run the drill again`,
    );
  }
}

export async function checkNewestCanary(
  job: WeeklyDrillJob,
  deps: CanaryCheckDeps,
): Promise<string> {
  const prefix = canaryPrefix(job);
  const keys = await deps.list(prefix);
  const object = newestCanaryKey(keys, prefix);
  const manifestKey = `${object}${MANIFEST_SUFFIX}`;
  const manifestText = await deps.get(manifestKey);
  const manifest = parseBackupManifest(manifestText, manifestKey);
  assertCanaryManifest(manifest, object, job);
  const ciphertext = await deps.get(object);
  const serverMajor = await deps.serverMajor();
  const signatureKey = `${manifestKey}${SIGNATURE_SUFFIX}`;
  const signed = {
    key: manifestKey,
    bytes: manifestText,
    signature: keys.includes(signatureKey)
      ? await deps.get(signatureKey)
      : undefined,
  };
  const plaintext = await refuseWhen(DecryptRefusedError, () =>
    decryptBackup(
      signed,
      {
        environment: job.environment,
        database: job.database,
        signingKeys: deps.signingKeys,
      },
      serverMajor,
      ciphertext,
      deps.decrypt,
    ),
  );
  const restored = await refuseWhen(RestoreFailedError, () =>
    deps.restore(plaintext),
  );
  assertRowsMatch(restored.rows, job.database);
  assertAuditFixture(restored.audit, job.database);
  return object;
}
