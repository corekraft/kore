import type {
  DrillRecordOutcome,
  RestoreDrill,
} from "./backup-drill-record.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup } from "./backup-restore.js";
import { MANIFEST_SUFFIX } from "./export-manifest.js";

const BACKUP_SUFFIX = ".sql.age";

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

export interface WeeklyDrillDeps {
  list: (prefix: string) => Promise<string[]>;
  get: (key: string) => Promise<string>;
  serverMajor: () => Promise<number>;
  decrypt: (armored: string) => Promise<string>;
  restore: (plaintext: string) => Promise<readonly CanaryRow[]>;
  record: (drill: RestoreDrill) => Promise<DrillRecordOutcome>;
}

export type WeeklyDrillOutcome =
  | { result: "passed"; object: string; recorded: DrillRecordOutcome }
  | { result: "failed"; reason: string; recorded: DrillRecordOutcome };

type Verdict =
  { passed: true; object: string } | { passed: false; reason: string };

function canaryPrefix(job: WeeklyDrillJob): string {
  return `${job.environment}/${job.namespace}/${job.cluster}/${job.database}/`;
}

function newestCanaryKey(keys: readonly string[], prefix: string): string {
  const newest = keys
    .filter((key) => key.startsWith(prefix) && key.endsWith(BACKUP_SUFFIX))
    .sort()
    .at(-1);
  if (newest === undefined) {
    throw new Error(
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
    throw new Error(
      `the backup ${key} is not of the canary database ${job.namespace}/${job.cluster}/${job.database}: its manifest names ${contents.namespace}/${contents.cluster}/${contents.database}; move the object out of the canary prefix, or correct the canary entry in the daily backup job, and nothing was decrypted`,
    );
  }
  if (!manifest.recipients.includes(job.drillRecipient)) {
    throw new Error(
      `the backup ${key} is not a canary backup: its manifest does not name the drill-only recipient, so it is a real-data backup; the weekly drill restores only canary backups, so move that object out of ${job.database}'s canary prefix and nothing was decrypted`,
    );
  }
}

function assertRowsMatch(rows: readonly CanaryRow[], database: string): void {
  if (JSON.stringify(rows) === JSON.stringify(canaryRows)) {
    return;
  }
  throw new Error(
    `the restored rows of ${database} differ from the fixed canary rows: ${rows.length} read, ${canaryRows.length} expected, and the rows read were ${JSON.stringify(rows)}; check that ${database} still holds its fixed rows, then run the drill again`,
  );
}

async function checkNewestCanary(
  job: WeeklyDrillJob,
  deps: WeeklyDrillDeps,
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
  const plaintext = await decryptBackup(
    manifest,
    await deps.serverMajor(),
    ciphertext,
    deps.decrypt,
  );
  assertRowsMatch(await deps.restore(plaintext), job.database);
  return object;
}

async function verdictOf(
  job: WeeklyDrillJob,
  deps: WeeklyDrillDeps,
): Promise<Verdict> {
  try {
    return { passed: true, object: await checkNewestCanary(job, deps) };
  } catch (error) {
    return {
      passed: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function runWeeklyRestoreDrill(
  job: WeeklyDrillJob,
  deps: WeeklyDrillDeps,
): Promise<WeeklyDrillOutcome> {
  const verdict = await verdictOf(job, deps);
  const recorded = await deps.record({
    database: job.database,
    source: "weekly-canary",
    result: verdict.passed ? "passed" : "failed",
  });
  return verdict.passed
    ? { result: "passed", object: verdict.object, recorded }
    : { result: "failed", reason: verdict.reason, recorded };
}
