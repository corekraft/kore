import { MANIFEST_SUFFIX, sha256 } from "./export-manifest.js";
import {
  OpenBaoRefusedError,
  parseOpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";

export interface OpenBaoSnapshotObject {
  object: string;
  stored: Buffer;
  manifest: string;
}

export interface OpenBaoSnapshotExpectation {
  environment: string;
  sealKeyId: string;
}

export interface CheckedOpenBaoSnapshot {
  object: string;
  sha256: string;
}

export interface DecryptedOpenBaoSnapshot extends CheckedOpenBaoSnapshot {
  plaintext: Buffer;
}

export function checkOpenBaoSnapshot(
  snapshot: OpenBaoSnapshotObject,
  expected: OpenBaoSnapshotExpectation,
): CheckedOpenBaoSnapshot {
  const manifest = parseOpenBaoSnapshotManifest(
    snapshot.manifest,
    `${snapshot.object}${MANIFEST_SUFFIX}`,
  );
  if (manifest.environment !== expected.environment) {
    throw new OpenBaoRefusedError(
      `the snapshot ${snapshot.object} is from environment "${manifest.environment}", not "${expected.environment}"; nothing was decrypted. The command reads the newest snapshot under ${expected.environment}/, so check that the daily OpenBao snapshot job of ${expected.environment} writes to this target, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot of ${expected.environment}`,
    );
  }
  if (manifest.sealKeyId !== expected.sealKeyId) {
    throw new OpenBaoRefusedError(
      `the snapshot ${snapshot.object} was taken under seal key id "${manifest.sealKeyId}", and this OpenBao holds "${expected.sealKeyId}"; a restore works only with the same seal key, so nothing was decrypted. Check current_key_id in the static seal block of the OpenBao config for ${expected.environment}, then wait for the daily OpenBao snapshot job to write a new snapshot under that key id, and run the command again, or run it with --from <object key> to name an older snapshot taken under "${expected.sealKeyId}"`,
    );
  }
  if (
    sha256(snapshot.stored) !== manifest.artifact.sha256.toLowerCase() ||
    snapshot.stored.byteLength !== manifest.artifact.bytes
  ) {
    throw new OpenBaoRefusedError(
      `the stored object ${snapshot.object} does not match its manifest (digest or size differs); nothing was decrypted. Check that the target holds the object the daily OpenBao snapshot job wrote, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot whose stored object matches its manifest`,
    );
  }
  return { object: snapshot.object, sha256: manifest.artifact.sha256 };
}

export async function decryptOpenBaoSnapshot(
  snapshot: OpenBaoSnapshotObject,
  expected: OpenBaoSnapshotExpectation,
  decrypt: (stored: Buffer) => Promise<Buffer>,
): Promise<DecryptedOpenBaoSnapshot> {
  const checked = checkOpenBaoSnapshot(snapshot, expected);
  return { ...checked, plaintext: await decrypt(snapshot.stored) };
}
