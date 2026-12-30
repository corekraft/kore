import { basename } from "node:path";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { backupSigningKeys } from "./backup-signing-keys.js";
import {
  SignatureRefusedError,
  verifySignedManifest,
  type SignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";
import { gunzipDump } from "./compress-dump.js";
import { MANIFEST_SUFFIX, sha256 } from "./export-manifest.js";

export class DecryptRefusedError extends Error {}

export interface RestoreRequest {
  environment: string;
  database: string;
  signingKeys?: SigningKeyList | undefined;
}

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

function assertRequested(
  manifest: BackupManifest,
  key: string,
  request: RestoreRequest,
): void {
  const { database } = manifest.contents;
  if (database !== request.database) {
    throw new DecryptRefusedError(
      `the manifest ${key} is of the database ${database}, not ${request.database}; a backup of another database cannot be restored here, so nothing was decrypted. Pick a backup of ${request.database}`,
    );
  }
}

function objectFileNamedBy(manifestKey: string): string {
  const last = basename(manifestKey);
  return last.endsWith(MANIFEST_SUFFIX)
    ? last.slice(0, -MANIFEST_SUFFIX.length)
    : last;
}

function verifiedManifest(
  signed: SignedManifest,
  request: RestoreRequest,
): BackupManifest {
  try {
    verifySignedManifest(
      signed,
      request.environment,
      request.signingKeys ?? backupSigningKeys,
    );
  } catch (error) {
    if (error instanceof SignatureRefusedError) {
      throw new DecryptRefusedError(error.message, { cause: error });
    }
    throw error;
  }
  const manifest = parseBackupManifest(signed.bytes, signed.key);
  if (manifest.environment !== request.environment) {
    throw new DecryptRefusedError(
      `the manifest ${signed.key} is of the environment ${manifest.environment}, not ${request.environment}; a backup of another environment cannot be restored here, so nothing was decrypted. Pick a backup of ${request.environment}`,
    );
  }
  const namedFile = objectFileNamedBy(signed.key);
  if (manifest.artifact.file !== namedFile) {
    throw new DecryptRefusedError(
      `the manifest ${signed.key} names the object file ${manifest.artifact.file}, not ${namedFile}; the manifest does not belong to ${namedFile}, so nothing was decrypted. Pick a backup whose manifest matches its object`,
    );
  }
  assertRequested(manifest, signed.key, request);
  return manifest;
}

export async function decryptBackup(
  signed: SignedManifest,
  request: RestoreRequest,
  serverMajor: number,
  ciphertext: string,
  decrypt: (ciphertext: string) => Promise<string>,
): Promise<string> {
  const manifest = verifiedManifest(signed, request);
  if (manifest.compression === "gzip") {
    throw new DecryptRefusedError(
      "this backup is gzip-compressed and must be read as bytes, so the text path refused it; nothing was decrypted. Use a kore version that restores gzip backups, or pick another backup",
    );
  }
  assertStoredObject(manifest, serverMajor, ciphertext);
  return await decrypt(ciphertext);
}

export async function decryptCompressedBackup(
  signed: SignedManifest,
  request: RestoreRequest,
  serverMajor: number,
  stored: Buffer,
  decryptBytes: (stored: Buffer) => Promise<Buffer>,
): Promise<string> {
  const manifest = verifiedManifest(signed, request);
  if (manifest.compression !== "gzip") {
    throw new DecryptRefusedError(
      "this backup is not gzip-compressed, so it has no gzip stream to read; use the plain restore path, and nothing was decrypted",
    );
  }
  assertStoredObject(manifest, serverMajor, stored);
  return gunzipDump(await decryptBytes(stored));
}
