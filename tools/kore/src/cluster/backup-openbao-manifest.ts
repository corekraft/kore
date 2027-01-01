import { sha256, type ExportManifest } from "./export-manifest.js";
import type { BackupTargetKind } from "./backup-manifest.js";

export const OPENBAO_SNAPSHOT_KIND = "openbao-raft-snapshot";
export const OPENBAO_SNAPSHOT_DATABASE = "raft";
export const OPENBAO_SNAPSHOT_FORMAT = "raft-snapshot";

export class OpenBaoRefusedError extends Error {}

export interface OpenBaoSnapshotManifest extends Omit<
  ExportManifest,
  "contents"
> {
  contents: {
    kind: "openbao-raft-snapshot";
    namespace: string;
    cluster: string;
    database: "raft";
    format: "raft-snapshot";
  };
  target: { kind: BackupTargetKind };
  recipients: string[];
  dump: { tool: "bao"; version: string };
  sealKeyId: string;
  snapshotJob?: string;
}

export interface OpenBaoSnapshotManifestInput {
  environment: string;
  createdAt: string;
  namespace: string;
  cluster: string;
  file: string;
  ciphertext: string;
  kind: BackupTargetKind;
  recipients: readonly string[];
  dumpVersion: string;
  sealKeyId: string;
  snapshotJob?: string;
}

function hasEnvelopeShape(manifest: Partial<OpenBaoSnapshotManifest>): boolean {
  const artifact = manifest.artifact;
  return (
    manifest.version === 1 &&
    typeof manifest.environment === "string" &&
    typeof manifest.createdAt === "string" &&
    typeof manifest.recipient === "string" &&
    typeof artifact?.file === "string" &&
    typeof artifact.sha256 === "string" &&
    typeof artifact.bytes === "number"
  );
}

function hasContentsShape(manifest: Partial<OpenBaoSnapshotManifest>): boolean {
  const contents = manifest.contents;
  return (
    contents?.kind === OPENBAO_SNAPSHOT_KIND &&
    typeof contents.namespace === "string" &&
    typeof contents.cluster === "string" &&
    contents.database === OPENBAO_SNAPSHOT_DATABASE &&
    contents.format === OPENBAO_SNAPSHOT_FORMAT
  );
}

function hasSealShape(manifest: Partial<OpenBaoSnapshotManifest>): boolean {
  return (
    (manifest.target?.kind === "interim" ||
      manifest.target?.kind === "off-host") &&
    Array.isArray(manifest.recipients) &&
    manifest.recipients.every((recipient) => typeof recipient === "string") &&
    manifest.dump?.tool === "bao" &&
    typeof manifest.dump.version === "string" &&
    typeof manifest.sealKeyId === "string" &&
    manifest.sealKeyId !== ""
  );
}

function hasJobShape(manifest: Partial<OpenBaoSnapshotManifest>): boolean {
  return (
    manifest.snapshotJob === undefined ||
    typeof manifest.snapshotJob === "string"
  );
}

function hasSnapshotShape(value: unknown): value is OpenBaoSnapshotManifest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const manifest = value as Partial<OpenBaoSnapshotManifest>;
  return (
    hasEnvelopeShape(manifest) &&
    hasContentsShape(manifest) &&
    hasSealShape(manifest) &&
    hasJobShape(manifest)
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function parseOpenBaoSnapshotManifest(
  text: string,
  key: string,
): OpenBaoSnapshotManifest {
  const value = parseJson(text);
  const kind = (value as { contents?: { kind?: unknown } } | undefined)
    ?.contents?.kind;
  if (kind === "cnpg-database") {
    throw new OpenBaoRefusedError(
      `the manifest at ${key} is a database backup, not an OpenBao snapshot; nothing was decrypted. Restore a database from its own backup, and pick an OpenBao snapshot here`,
    );
  }
  if (kind !== undefined && kind !== OPENBAO_SNAPSHOT_KIND) {
    throw new OpenBaoRefusedError(
      `the manifest at ${key} holds contents of kind ${JSON.stringify(kind)}, not an OpenBao raft snapshot; nothing was decrypted. Pick an OpenBao snapshot`,
    );
  }
  if (!hasSnapshotShape(value)) {
    throw new OpenBaoRefusedError(
      `the manifest at ${key} is missing or is not an OpenBao snapshot manifest, or its sealKeyId is missing, or its snapshotJob is not a string; nothing was decrypted. Pick another snapshot, or check that the snapshot job wrote a complete manifest beside its object`,
    );
  }
  return value;
}

export function buildOpenBaoSnapshotManifest(
  input: OpenBaoSnapshotManifestInput,
): OpenBaoSnapshotManifest {
  if (input.sealKeyId === "") {
    throw new Error(
      "the seal key id is empty, so the snapshot cannot name the seal it needs; read current_key_id from the OpenBao seal config and pass that value",
    );
  }
  return {
    version: 1,
    environment: input.environment,
    createdAt: input.createdAt,
    recipient: input.recipients.join(","),
    contents: {
      kind: OPENBAO_SNAPSHOT_KIND,
      namespace: input.namespace,
      cluster: input.cluster,
      database: OPENBAO_SNAPSHOT_DATABASE,
      format: OPENBAO_SNAPSHOT_FORMAT,
    },
    artifact: {
      file: input.file,
      sha256: sha256(input.ciphertext),
      bytes: Buffer.byteLength(input.ciphertext),
    },
    target: { kind: input.kind },
    recipients: [...input.recipients],
    dump: { tool: "bao", version: input.dumpVersion },
    sealKeyId: input.sealKeyId,
    ...(input.snapshotJob === undefined
      ? {}
      : { snapshotJob: input.snapshotJob }),
  };
}
