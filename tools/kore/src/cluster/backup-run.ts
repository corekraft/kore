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
