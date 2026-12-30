import { inClusterFreshnessStore } from "./backup-freshness-api.js";
import {
  drillEvidenceOf,
  freshnessRecordOf,
  type DrillStatusSource,
} from "./backup-freshness.js";
import {
  backupObject,
  backupStamp,
  serviceBackupObject,
  type BackupObject,
  type ServicePath,
} from "./backup-layout.js";
import {
  buildBackupManifest,
  type BackupManifest,
  type BackupTargetKind,
} from "./backup-manifest.js";
import { ownTargetOf, type OwnTarget } from "./backup-database-target.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";
import type { DumpResult } from "./backup-tools.js";

export interface BackupJob {
  environment: string;
  namespace: string;
  cluster: string;
  database: string;
  servicePath?: ServicePath | undefined;
  kind: BackupTargetKind;
  canary: boolean;
  recipients: readonly string[];
  drillRecipient?: string | undefined;
  now: Date;
}

export interface BackupSignature {
  keyName: string;
  keyVersion: number;
  manifestSha256: string;
  signature: string;
}

export type BackupSigner = (manifest: string) => Promise<BackupSignature>;

export interface BackupDeps {
  dump: (database: string) => Promise<DumpResult>;
  encrypt: (
    recipients: readonly string[],
    plaintext: string,
  ) => Promise<string>;
  sign: BackupSigner;
  store: ObjectStore;
  record?: (manifest: BackupManifest, body: Buffer) => Promise<void>;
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
  ownTarget?: OwnTarget | undefined;
  drillRecipient?: string | undefined;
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

function drillRecipientOf(entry: unknown, index: number): string | undefined {
  const value: unknown =
    typeof entry === "object" && entry !== null
      ? Reflect.get(entry, "drillRecipient")
      : undefined;
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || value === "") {
    throw new Error(
      `--databases entry ${index} names a drillRecipient that is not a non-empty text: set the public recipient, or remove the field`,
    );
  }
  return value;
}

function batchDatabaseOf(entry: unknown, index: number): BatchDatabase {
  const field = (name: (typeof batchFields)[number]): string => {
    const value: unknown =
      typeof entry === "object" && entry !== null
        ? Reflect.get(entry, name)
        : undefined;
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
    ownTarget: ownTargetOf(entry, index),
    drillRecipient: drillRecipientOf(entry, index),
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

function objectOf(job: BackupJob): BackupObject {
  const stamp = backupStamp(job.now);
  if (job.servicePath !== undefined) {
    return serviceBackupObject(
      {
        ...job.servicePath,
        environment: job.environment,
        database: job.cluster,
      },
      stamp,
    );
  }
  return backupObject(
    {
      environment: job.environment,
      namespace: job.namespace,
      cluster: job.cluster,
      database: job.database,
    },
    stamp,
  );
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
  const names = objectOf(job);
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
  const body = Buffer.from(ciphertext);
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
  await deps.store.put(names.object, body, "application/octet-stream");
  const { SIGNATURE_SUFFIX, sha256 } = await import("./export-manifest.js");
  const signature = await deps.sign(manifestText);
  const expectedDigest = sha256(manifestText);
  if (signature.manifestSha256 !== expectedDigest) {
    throw new Error(
      `the signer returned manifestSha256 ${signature.manifestSha256}, which does not match the SHA-256 ${expectedDigest} of the manifest text; no signature or manifest was stored, so fix the signer and run the backup again`,
    );
  }
  await deps.store.put(
    `${names.manifest}${SIGNATURE_SUFFIX}`,
    Buffer.from(`${JSON.stringify(signature, null, 2)}\n`),
    "application/json",
  );
  await deps.store.put(
    names.manifest,
    Buffer.from(manifestText),
    "application/json",
  );
  await deps.record?.(manifest, body);
  return { object: names.object, manifest: names.manifest };
}

export function freshnessRecorder(
  env: NodeJS.ProcessEnv,
  drills?: DrillStatusSource,
): NonNullable<BackupDeps["record"]> {
  const store = inClusterFreshnessStore(env);
  return async (manifest, body) => {
    const evidence = await drillEvidenceOf(drills);
    const record = freshnessRecordOf(manifest, body, evidence);
    await store.put(record.database, JSON.stringify(record));
  };
}
