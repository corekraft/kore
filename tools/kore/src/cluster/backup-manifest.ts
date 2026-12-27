import { sha256, type ExportManifest } from "./export-manifest.js";
import type { DumpHeader } from "./backup-header.js";

export type BackupTargetKind = "interim" | "off-host";

export interface BackupManifest extends ExportManifest {
  target: { kind: BackupTargetKind };
  recipients: string[];
  dump: { tool: "pg_dump"; version: string; postgresMajor: number };
  compression?: "gzip";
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

function hasExportShape(manifest: Partial<BackupManifest>): boolean {
  const contents = manifest.contents;
  const artifact = manifest.artifact;
  return (
    manifest.version === 1 &&
    typeof manifest.environment === "string" &&
    typeof manifest.createdAt === "string" &&
    typeof manifest.recipient === "string" &&
    typeof artifact?.file === "string" &&
    typeof artifact.sha256 === "string" &&
    typeof artifact.bytes === "number" &&
    contents?.kind === "cnpg-database" &&
    typeof contents.namespace === "string" &&
    typeof contents.cluster === "string" &&
    typeof contents.database === "string" &&
    contents.format === "pg_dump-plain"
  );
}

function hasBackupShape(manifest: Partial<BackupManifest>): boolean {
  return (
    (manifest.target?.kind === "interim" ||
      manifest.target?.kind === "off-host") &&
    Array.isArray(manifest.recipients) &&
    manifest.recipients.every((recipient) => typeof recipient === "string") &&
    manifest.dump?.tool === "pg_dump" &&
    typeof manifest.dump.version === "string" &&
    typeof manifest.dump.postgresMajor === "number"
  );
}

function isBackupManifest(value: unknown): value is BackupManifest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const manifest = value as Partial<BackupManifest>;
  return hasExportShape(manifest) && hasBackupShape(manifest);
}

export function parseBackupManifest(text: string, key: string): BackupManifest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = undefined;
  }
  const compression = (value as Partial<BackupManifest> | undefined)
    ?.compression;
  if (compression !== undefined && compression !== "gzip") {
    throw new Error(
      `the manifest at ${key} names compression ${JSON.stringify(compression)} that this tool cannot read; nothing was decrypted. Restore it with a kore version that reads that compression, or pick another backup`,
    );
  }
  if (!isBackupManifest(value)) {
    throw new Error(
      `the manifest at ${key} is missing or is not a backup manifest; nothing was decrypted. Pick another backup, or check that the backup job wrote a complete manifest beside its object`,
    );
  }
  return value;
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
