import type { BackupManifest } from "./backup-manifest.js";
import { gunzipDump } from "./compress-dump.js";
import { sha256 } from "./export-manifest.js";

export class DecryptRefusedError extends Error {}

function assertStoredObject(
  manifest: BackupManifest,
  serverMajor: number,
  stored: string | Buffer,
): void {
  if (
    sha256(stored) !== manifest.artifact.sha256.toLowerCase() ||
    Buffer.byteLength(stored) !== manifest.artifact.bytes
  ) {
    throw new DecryptRefusedError(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
    );
  }
  const { postgresMajor } = manifest.dump;
  if (postgresMajor !== serverMajor) {
    throw new DecryptRefusedError(
      `the backup was taken from PostgreSQL ${postgresMajor} and this server is ${serverMajor}; restore needs the same major, so nothing was decrypted`,
    );
  }
}

export async function decryptBackup(
  manifest: BackupManifest,
  serverMajor: number,
  ciphertext: string,
  decrypt: (ciphertext: string) => Promise<string>,
): Promise<string> {
  if (manifest.compression === "gzip") {
    throw new DecryptRefusedError(
      "this backup is gzip-compressed and must be read as bytes, so the text path refused it; nothing was decrypted. Use a kore version that restores gzip backups, or pick another backup",
    );
  }
  assertStoredObject(manifest, serverMajor, ciphertext);
  return await decrypt(ciphertext);
}

export async function decryptCompressedBackup(
  manifest: BackupManifest,
  serverMajor: number,
  stored: Buffer,
  decryptBytes: (stored: Buffer) => Promise<Buffer>,
): Promise<string> {
  if (manifest.compression !== "gzip") {
    throw new DecryptRefusedError(
      "this backup is not gzip-compressed, so it has no gzip stream to read; use the plain restore path, and nothing was decrypted",
    );
  }
  assertStoredObject(manifest, serverMajor, stored);
  return gunzipDump(await decryptBytes(stored));
}
