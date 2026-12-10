import type { BackupManifest } from "./backup-manifest.js";
import { sha256 } from "./export-manifest.js";

export class DecryptRefusedError extends Error {}

export async function decryptBackup(
  manifest: BackupManifest,
  serverMajor: number,
  ciphertext: string,
  decrypt: (ciphertext: string) => Promise<string>,
): Promise<string> {
  if (
    sha256(ciphertext) !== manifest.artifact.sha256.toLowerCase() ||
    Buffer.byteLength(ciphertext) !== manifest.artifact.bytes
  ) {
    throw new DecryptRefusedError(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted; check the stored object for a partial or changed upload, then pick another backup, or run the backup job again to write a new one",
    );
  }
  const { postgresMajor } = manifest.dump;
  if (postgresMajor !== serverMajor) {
    throw new DecryptRefusedError(
      `the backup was taken from PostgreSQL ${postgresMajor} and this server is ${serverMajor}; restore needs the same major, so nothing was decrypted; take a new backup from this server, or restore into a PostgreSQL ${postgresMajor} server`,
    );
  }
  return await decrypt(ciphertext);
}
