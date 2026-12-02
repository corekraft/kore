import { sha256, type ExportManifest } from "./export-manifest.js";
import type { DumpHeader } from "./backup-header.js";

export type BackupTargetKind = "interim" | "off-host";

export interface BackupManifest extends ExportManifest {
  target: { kind: BackupTargetKind };
  recipients: string[];
  dump: { tool: "pg_dump"; version: string; postgresMajor: number };
}

export interface BackupManifestInput {
  environment: string;
  createdAt: string;
  namespace: string;
  cluster: string;
  database: string;
  file: string;
  ciphertext: string;
  kind: BackupTargetKind;
  recipients: readonly string[];
  header: DumpHeader;
}

export function buildBackupManifest(
  input: BackupManifestInput,
): BackupManifest {
  return {
    version: 1,
    environment: input.environment,
    createdAt: input.createdAt,
    recipient: input.recipients.join(","),
    contents: {
      kind: "cnpg-database",
      namespace: input.namespace,
      cluster: input.cluster,
      database: input.database,
      format: "pg_dump-plain",
    },
    artifact: {
      file: input.file,
      sha256: sha256(input.ciphertext),
      bytes: Buffer.byteLength(input.ciphertext),
    },
    target: { kind: input.kind },
    recipients: [...input.recipients],
    dump: {
      tool: "pg_dump",
      version: input.header.dumpVersion,
      postgresMajor: input.header.postgresMajor,
    },
  };
}
