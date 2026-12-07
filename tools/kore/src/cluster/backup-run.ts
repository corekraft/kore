import { backupObject, backupStamp } from "./backup-layout.js";
import {
  buildBackupManifest,
  type BackupTargetKind,
} from "./backup-manifest.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";
import type { DumpResult } from "./backup-tools.js";

export interface BackupJob {
  environment: string;
  namespace: string;
  cluster: string;
  database: string;
  kind: BackupTargetKind;
  canary: boolean;
  recipients: readonly string[];
  drillRecipient?: string | undefined;
  now: Date;
}

export interface BackupDeps {
  dump: (database: string) => Promise<DumpResult>;
  encrypt: (
    recipients: readonly string[],
    plaintext: string,
  ) => Promise<string>;
  store: ObjectStore;
}

export interface BackupOutcome {
  object: string;
  manifest: string;
}

export interface BatchDatabase {
  namespace: string;
  cluster: string;
  postgresDatabase: string;
  host: string;
  user: string;
}

export interface BatchFailure {
  namespace: string;
  cluster: string;
  error: string;
}

export interface BackupBatch {
  backups: (BackupOutcome & { namespace: string; cluster: string })[];
  failures: BatchFailure[];
}

const batchFields = [
  "namespace",
  "cluster",
  "postgresDatabase",
  "host",
  "user",
] as const;

function batchDatabaseOf(entry: unknown, index: number): BatchDatabase {
  const record: Record<string, unknown> =
    typeof entry === "object" && entry !== null
      ? (entry as Record<string, unknown>)
      : {};
  const field = (name: (typeof batchFields)[number]): string => {
    const value = record[name];
    if (typeof value !== "string" || value === "") {
      throw new Error(
        `--databases entry ${index} needs a non-empty ${name}, as the platform-config backup job values give it`,
      );
    }
    return value;
  };
  return {
    namespace: field("namespace"),
    cluster: field("cluster"),
    postgresDatabase: field("postgresDatabase"),
    host: field("host"),
    user: field("user"),
  };
}

export function parseBatchDatabases(text: string): BatchDatabase[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `--databases must be a JSON list of databases: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error(
      "--databases must be a JSON list of databases, not a single object",
    );
  }
  if (parsed.length === 0) {
    throw new Error(
      "--databases must list at least one database; a run with none has nothing to back up",
    );
  }
  const databases = parsed.map(batchDatabaseOf);
  const seen = new Set<string>();
  for (const { namespace, cluster } of databases) {
    const key = `${namespace}/${cluster}`;
    if (seen.has(key)) {
      throw new Error(
        `--databases lists ${key} twice: each namespace and cluster is dumped once per run`,
      );
    }
    seen.add(key);
  }
  return databases;
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function byNamespaceThenCluster(
  left: BatchDatabase,
  right: BatchDatabase,
): number {
  return (
    compareText(left.namespace, right.namespace) ||
    compareText(left.cluster, right.cluster)
  );
}

export async function runBackupBatch(
  databases: readonly BatchDatabase[],
  backupOne: (database: BatchDatabase) => Promise<BackupOutcome>,
): Promise<BackupBatch> {
  const batch: BackupBatch = { backups: [], failures: [] };
  for (const database of [...databases].sort(byNamespaceThenCluster)) {
    const { namespace, cluster } = database;
    try {
      const outcome = await backupOne(database);
      batch.backups.push({ namespace, cluster, ...outcome });
    } catch (error) {
      batch.failures.push({
        namespace,
        cluster,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return batch;
}

export async function runBackup(
  deps: BackupDeps,
  job: BackupJob,
): Promise<BackupOutcome> {
  const recipients = backupRecipients({
    canary: job.canary,
    recipients: job.recipients,
    drillRecipient: job.drillRecipient,
  });
  const names = backupObject(
    {
      environment: job.environment,
      namespace: job.namespace,
      cluster: job.cluster,
      database: job.database,
    },
    backupStamp(job.now),
  );
  const dump = await deps.dump(job.database);
  const ciphertext = await deps.encrypt(recipients, dump.plaintext);
  const manifest = buildBackupManifest({
    environment: job.environment,
    createdAt: job.now.toISOString(),
    namespace: job.namespace,
    cluster: job.cluster,
    database: job.database,
    file: names.file,
    ciphertext,
    kind: job.kind,
    recipients,
    header: dump.header,
  });
  await deps.store.put(
    names.object,
    Buffer.from(ciphertext),
    "application/octet-stream",
  );
  await deps.store.put(
    names.manifest,
    Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
    "application/json",
  );
  return { object: names.object, manifest: names.manifest };
}
