import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup, DecryptRefusedError } from "./backup-restore.js";
import { MANIFEST_SUFFIX } from "./export-manifest.js";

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
  restore: (plaintext: string) => Promise<readonly CanaryRow[]>;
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

export async function checkNewestCanary(
  job: WeeklyDrillJob,
  deps: CanaryCheckDeps,
): Promise<string> {
  const prefix = canaryPrefix(job);
  const object = newestCanaryKey(await deps.list(prefix), prefix);
  const manifestKey = `${object}${MANIFEST_SUFFIX}`;
  const manifest = parseBackupManifest(
    await deps.get(manifestKey),
    manifestKey,
  );
  assertCanaryManifest(manifest, object, job);
  const ciphertext = await deps.get(object);
  const serverMajor = await deps.serverMajor();
  const plaintext = await refuseWhen(DecryptRefusedError, () =>
    decryptBackup(manifest, serverMajor, ciphertext, deps.decrypt),
  );
  assertRowsMatch(
    await refuseWhen(RestoreFailedError, () => deps.restore(plaintext)),
    job.database,
  );
  return object;
}
