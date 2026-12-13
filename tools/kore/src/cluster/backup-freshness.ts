import { sha256 } from "./export-manifest.js";
import type { BackupManifest } from "./backup-manifest.js";
import type { FreshnessRecord } from "./backup-records.js";

export function freshnessRecordOf(
  manifest: BackupManifest,
  body: Buffer,
): FreshnessRecord {
  return {
    database: manifest.contents.cluster,
    manifestDigest: manifest.artifact.sha256,
    sizeBytes: manifest.artifact.bytes,
    time: manifest.createdAt,
    uploadDigest: sha256(body),
    uploadSizeBytes: body.byteLength,
  };
}
