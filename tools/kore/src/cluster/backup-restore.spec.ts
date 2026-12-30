import { expect, test, vi } from "vitest";
import { decryptBackup, DecryptRefusedError } from "./backup-restore.js";
import type { SignedManifest, SigningKeyList } from "./backup-signature.js";
import { SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  CIPHER,
  keys,
  MANIFEST_KEY,
  manifest,
  PLAIN,
  refusalOf,
  REQUEST,
  signedBy,
  signatureFor,
  stranger,
  gzipManifest,
} from "./backup-restore.fixtures.js";

function decryptWith(signed: SignedManifest, major = 17) {
  const decrypt = vi.fn(async () => PLAIN);
  const attempt = decryptBackup(signed, REQUEST, major, CIPHER, decrypt);
  return { attempt, decrypt };
}

test("a backup that its signature covers is decrypted and its plaintext returned", async () => {
  const { attempt, decrypt } = decryptWith(signedBy(manifest(17)));
  await expect(attempt).resolves.toBe(PLAIN);
  expect(decrypt).toHaveBeenCalledWith(CIPHER);
});

test("a backup whose signature file is missing is refused before any decryption", async () => {
  const { attempt, decrypt } = decryptWith({
    ...signedBy(manifest(17)),
    signature: undefined,
  });
  expect(await refusalOf(attempt)).toEqual(
    new DecryptRefusedError(
      `the signature file ${MANIFEST_KEY}${SIGNATURE_SUFFIX} is missing beside its manifest: the backup job did not sign this backup, or the upload stopped before the signature; nothing was decrypted. Pick another backup, or run the backup job again so it signs and uploads the signature`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a signature file that does not parse is refused before any decryption", async () => {
  const { attempt, decrypt } = decryptWith({
    ...signedBy(manifest(17)),
    signature: "not json",
  });
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining(
      `the signature file ${MANIFEST_KEY}${SIGNATURE_SUFFIX} does not parse`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a signature that does not verify with the listed key is refused before any decryption", async () => {
  const { attempt, decrypt } = decryptWith(
    signedBy(manifest(17), { by: stranger.privateKey }),
  );
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining(
      `the signature of ${MANIFEST_KEY}${SIGNATURE_SUFFIX} does not verify`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a manifest changed by one byte after signing is refused as changed, and nothing is decrypted", async () => {
  const signed = signedBy(manifest(17));
  const { attempt, decrypt } = decryptWith({
    ...signed,
    bytes: signed.bytes.replace("17", "18"),
  });
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining(
      `the manifest ${MANIFEST_KEY} changed after it was signed`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a key of another environment is refused and names that environment", async () => {
  const otherEnvironment: SigningKeyList = {
    ...keys,
    "kore-nonprod": [
      { name: "backup-nonprod", version: 1, publicKey: stranger.publicKey },
    ],
  };
  const decrypt = vi.fn(async () => PLAIN);
  const attempt = decryptBackup(
    signedBy(manifest(17), { keyName: "backup-nonprod" }),
    { ...REQUEST, signingKeys: otherEnvironment },
    17,
    CIPHER,
    decrypt,
  );
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining(
      "is a key of another environment (kore-nonprod), not of vps",
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a key name that the environment's list does not hold is refused", async () => {
  const { attempt, decrypt } = decryptWith(
    signedBy(manifest(17), { keyName: "backup-retired" }),
  );
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining("is not in the signing key list of vps"),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a backup signed by an older key version that stays in the list is decrypted", async () => {
  const { attempt } = decryptWith(signedBy(manifest(17), { keyVersion: 1 }));
  await expect(attempt).resolves.toBe(PLAIN);
});

test("a valid manifest and signature of another database, copied to this path, is refused", async () => {
  const otherDatabase = manifest(17, {
    contents: { ...manifest(17).contents, database: "billing" },
  });
  const { attempt, decrypt } = decryptWith(signedBy(otherDatabase));
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining(
      `the manifest ${MANIFEST_KEY} is of the database billing, not app`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a manifest of another environment is refused before any decryption", async () => {
  const foreign = manifest(17, { environment: "kore-nonprod" });
  const { attempt, decrypt } = decryptWith(signedBy(foreign));
  expect(await refusalOf(attempt)).toEqual(
    new DecryptRefusedError(
      `the manifest ${MANIFEST_KEY} is of the environment kore-nonprod, not vps; a backup of another environment cannot be restored here, so nothing was decrypted. Pick a backup of vps`,
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a PostgreSQL major mismatch is reported after the signature holds, before any decryption", async () => {
  const { attempt, decrypt } = decryptWith(signedBy(manifest(17)), 16);
  expect(await refusalOf(attempt)).toEqual(
    new DecryptRefusedError(
      "the backup was taken from PostgreSQL 17 and this server is 16; restore needs the same major, so nothing was decrypted",
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("an object whose digest no longer matches its signed manifest is refused before any decryption", async () => {
  const wrongDigest = manifest(17, {
    artifact: {
      file: manifest(17).artifact.file,
      sha256: "0".repeat(64),
      bytes: Buffer.byteLength(CIPHER),
    },
  });
  const { attempt, decrypt } = decryptWith(signedBy(wrongDigest));
  expect(await refusalOf(attempt)).toEqual(
    new DecryptRefusedError(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("the text path refuses a gzip backup, so a compressed object is never read as text", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const { attempt, decrypt } = decryptWith(signedBy(gzipManifest(stored)));
  expect(await refusalOf(attempt)).toBeInstanceOf(DecryptRefusedError);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a signature whose key version the list does not hold is refused as not in the list", async () => {
  const bytes = JSON.stringify(manifest(17));
  const { attempt } = decryptWith({
    key: MANIFEST_KEY,
    bytes,
    signature: signatureFor(bytes, { by: stranger.privateKey, keyVersion: 9 }),
  });
  expect(await refusalOf(attempt)).toHaveProperty(
    "message",
    expect.stringContaining("is not in the signing key list of vps"),
  );
});
