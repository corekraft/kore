import { createPublicKey, verify } from "node:crypto";
import { sha256, SIGNATURE_SUFFIX } from "./export-manifest.js";

export class SignatureRefusedError extends Error {}

export interface SigningKey {
  name: string;
  version: number;
  publicKey: string;
}

export type SigningKeyList = Readonly<Record<string, readonly SigningKey[]>>;

export interface SignedManifest {
  key: string;
  bytes: string;
  signature: string | undefined;
}

interface SignatureFile {
  keyName: string;
  keyVersion: number;
  manifestSha256: string;
  signature: string;
}

function refuse(message: string): never {
  throw new SignatureRefusedError(message);
}

function isSignatureFile(value: unknown): value is SignatureFile {
  const file = value as Partial<SignatureFile> | null | undefined;
  return (
    typeof file === "object" &&
    file !== null &&
    typeof file.keyName === "string" &&
    typeof file.keyVersion === "number" &&
    typeof file.manifestSha256 === "string" &&
    typeof file.signature === "string"
  );
}

function parseSignatureFile(text: string, signatureKey: string): SignatureFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = undefined;
  }
  if (!isSignatureFile(value)) {
    refuse(
      `the signature file ${signatureKey} does not parse: it needs keyName, keyVersion, manifestSha256 and signature; nothing was decrypted. Pick another backup, or sign the backup again with the backup job`,
    );
  }
  return value;
}

function listed(keys: readonly SigningKey[]): string {
  return keys.length === 0
    ? "no key"
    : keys.map((key) => `${key.name} version ${key.version}`).join(", ");
}

function keyOf(
  keys: SigningKeyList,
  environment: string,
  file: SignatureFile,
): SigningKey {
  const own = keys[environment] ?? [];
  const match = own.find(
    (key) => key.name === file.keyName && key.version === file.keyVersion,
  );
  if (match !== undefined) {
    return match;
  }
  const label = `the key ${file.keyName} version ${file.keyVersion}`;
  const elsewhere = Object.entries(keys).find(
    ([other, list]) =>
      other !== environment &&
      list.some(
        (key) => key.name === file.keyName && key.version === file.keyVersion,
      ),
  );
  if (elsewhere !== undefined) {
    refuse(
      `${label} is a key of another environment (${elsewhere[0]}), not of ${environment}; nothing was decrypted. Pick a backup that the backup job of ${environment} signed`,
    );
  }
  return refuse(
    `${label} is not in the signing key list of ${environment}, which holds ${listed(own)}; nothing was decrypted. Add the public key of ${file.keyName} version ${file.keyVersion} to the list of ${environment} in tools/kore/src/cluster/backup-signing-keys.ts, or pick a backup that a listed key signed`,
  );
}

function publicKeyOf(key: SigningKey, environment: string) {
  let publicKey;
  try {
    publicKey = createPublicKey(key.publicKey);
  } catch {
    throw new Error(
      `the public key of ${key.name} version ${key.version} in the signing key list of ${environment} is not a PEM public key; fix its entry in tools/kore/src/cluster/backup-signing-keys.ts, then run the restore again`,
    );
  }
  const curve = publicKey.asymmetricKeyDetails?.namedCurve ?? "none";
  if (publicKey.asymmetricKeyType !== "ec" || curve !== "prime256v1") {
    throw new Error(
      `the public key of ${key.name} version ${key.version} in the signing key list of ${environment} is not an EC P-256 public key: its key type is ${publicKey.asymmetricKeyType ?? "unknown"} and its curve is ${curve}; fix its entry in tools/kore/src/cluster/backup-signing-keys.ts, then run the restore again`,
    );
  }
  return publicKey;
}

export function verifySignedManifest(
  signed: SignedManifest,
  environment: string,
  keys: SigningKeyList,
): void {
  const signatureKey = `${signed.key}${SIGNATURE_SUFFIX}`;
  if (signed.signature === undefined) {
    refuse(
      `the signature file ${signatureKey} is missing beside its manifest: the backup job did not sign this backup, or the upload stopped before the signature; nothing was decrypted. Pick another backup, or run the backup job again so it signs and uploads the signature`,
    );
  }
  const file = parseSignatureFile(signed.signature, signatureKey);
  if (file.manifestSha256 !== sha256(signed.bytes)) {
    refuse(
      `the manifest ${signed.key} changed after it was signed: its bytes do not have the SHA-256 that ${signatureKey} names; nothing was decrypted. Pick another backup, because a manifest that changed must not be restored`,
    );
  }
  const key = keyOf(keys, environment, file);
  const holds = verify(
    "SHA256",
    Buffer.from(file.manifestSha256),
    publicKeyOf(key, environment),
    Buffer.from(file.signature, "base64"),
  );
  if (!holds) {
    refuse(
      `the signature of ${signatureKey} does not verify with the key ${key.name} version ${key.version}; nothing was decrypted. Pick another backup, or check that the backup job signs with the key that the list holds`,
    );
  }
}
