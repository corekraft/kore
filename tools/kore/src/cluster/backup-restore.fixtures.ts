import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import type { BackupManifest } from "./backup-manifest.js";
import type { SignedManifest, SigningKeyList } from "./backup-signature.js";
import { sha256 } from "./export-manifest.js";

export const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
export const PLAIN = "CREATE TABLE t (id int);\n";
export const MANIFEST_KEY =
  "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age.manifest.json";

function madeUpPair(): { privateKey: KeyObject; publicKey: string } {
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return {
    privateKey: pair.privateKey,
    publicKey: pair.publicKey
      .export({ type: "spki", format: "pem" })
      .toString(),
  };
}

const listed = madeUpPair();
const rotated = madeUpPair();
export const stranger = madeUpPair();

export const keys: SigningKeyList = {
  vps: [
    { name: "backup-vps", version: 1, publicKey: listed.publicKey },
    { name: "backup-vps", version: 2, publicKey: rotated.publicKey },
  ],
};

export const REQUEST = {
  environment: "vps",
  database: "app",
  signingKeys: keys,
};

export function signatureFor(
  text: string,
  options: { keyName?: string; keyVersion?: number; by?: KeyObject } = {},
): string {
  const digest = sha256(text);
  return JSON.stringify({
    keyName: options.keyName ?? "backup-vps",
    keyVersion: options.keyVersion ?? 1,
    manifestSha256: digest,
    signature: sign(
      "SHA256",
      Buffer.from(digest),
      options.by ?? listed.privateKey,
    ).toString("base64"),
  });
}

export function manifest(
  postgresMajor: number,
  overrides: Partial<BackupManifest> = {},
): BackupManifest {
  return {
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: "age1x",
    contents: {
      kind: "cnpg-database",
      namespace: "golden-path",
      cluster: "pg-main",
      database: "app",
      format: "pg_dump-plain",
    },
    artifact: {
      file: "2026-11-23T04-05-06Z.sql.age",
      sha256: sha256(CIPHER),
      bytes: Buffer.byteLength(CIPHER),
    },
    target: { kind: "off-host" },
    recipients: ["age1x"],
    dump: { tool: "pg_dump", version: "18.1", postgresMajor },
    ...overrides,
  };
}

export function gzipManifest(stored: Buffer): BackupManifest {
  return {
    ...manifest(17),
    artifact: {
      file: "2026-11-23T04-05-06Z.sql.age",
      sha256: sha256(stored),
      bytes: stored.length,
    },
    compression: "gzip",
  };
}

export function signedBy(
  value: BackupManifest,
  options: { keyName?: string; keyVersion?: number; by?: KeyObject } = {},
): SignedManifest {
  const bytes = JSON.stringify(value);
  return {
    key: MANIFEST_KEY,
    bytes,
    signature: signatureFor(bytes, options),
  };
}

export function refusalOf(attempt: Promise<unknown>): Promise<unknown> {
  return attempt.then(
    () => undefined,
    (error: unknown) => error,
  );
}
