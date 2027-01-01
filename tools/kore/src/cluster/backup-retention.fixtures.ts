import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { hasServicePath, parseBackupObject } from "./backup-layout.js";
import type { RetentionCheck } from "./backup-retention.js";
import type { SigningKeyList } from "./backup-signature.js";
import {
  MANIFEST_SUFFIX,
  SIGNATURE_SUFFIX,
  sha256,
} from "./export-manifest.js";

function pair(): { publicKey: string; privateKey: KeyObject } {
  const made = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return {
    publicKey: made.publicKey
      .export({ type: "spki", format: "pem" })
      .toString(),
    privateKey: made.privateKey,
  };
}

const main = pair();
const other = pair();

export const TEST_SIGNING_KEYS: SigningKeyList = {
  vps: [{ name: "backup-vps", version: 1, publicKey: main.publicKey }],
  nonprod: [{ name: "backup-vps", version: 1, publicKey: main.publicKey }],
};

function environmentOf(objectKey: string): string {
  const match = /\/environment=([^/]+)\//.exec(objectKey);
  return match?.[1] ?? objectKey.split("/")[0]!;
}

export function manifestTextFor(objectKey: string): string {
  const environment = environmentOf(objectKey);
  const object = parseBackupObject(objectKey, environment);
  const location = hasServicePath(object)
    ? {
        namespace: "service",
        cluster: object.database,
        database: object.database,
      }
    : {
        namespace: object.namespace,
        cluster: object.cluster,
        database: object.database,
      };
  return JSON.stringify({
    version: 1,
    environment,
    recipient: "age1test",
    createdAt: "2026-11-01T02:00:00Z",
    contents: {
      kind: "cnpg-database",
      ...location,
      format: "pg_dump-plain",
    },
    artifact: { file: object.file, sha256: "0".repeat(64), bytes: 0 },
    target: { kind: "interim" },
    recipients: ["age1test"],
    dump: { tool: "pg_dump", version: "17", postgresMajor: 17 },
  });
}

export function signatureText(
  manifest: string,
  options: {
    keyName?: string;
    keyVersion?: number;
    privateKey?: KeyObject;
  } = {},
): string {
  const keyName = options.keyName ?? "backup-vps";
  const keyVersion = options.keyVersion ?? 1;
  const privateKey = options.privateKey ?? main.privateKey;
  const digest = sha256(manifest);
  const signature = sign("SHA256", Buffer.from(digest), privateKey).toString(
    "base64",
  );
  return JSON.stringify({
    keyName,
    keyVersion,
    manifestSha256: digest,
    signature,
  });
}

export function otherKeySignature(manifest: string): string {
  return signatureText(manifest, {
    keyName: "backup-other",
    keyVersion: 1,
    privateKey: other.privateKey,
  });
}

export function writeSet(
  entries: Map<string, string>,
  objectKey: string,
  manifest = manifestTextFor(objectKey),
  signature = signatureText(manifest),
): string[] {
  const manifestKey = `${objectKey}${MANIFEST_SUFFIX}`;
  const signatureKey = `${manifestKey}${SIGNATURE_SUFFIX}`;
  entries.set(manifestKey, manifest);
  entries.set(signatureKey, signature);
  return [objectKey, manifestKey, signatureKey];
}

export function readerOf(
  entries: ReadonlyMap<string, string>,
): (key: string) => Promise<string> {
  return async (key) => {
    const text = entries.get(key);
    if (text === undefined) {
      throw new Error(`no test object at ${key}`);
    }
    return text;
  };
}

const sharedEntries = new Map<string, string>();

export function signSet(objectKey: string): string[] {
  return writeSet(sharedEntries, objectKey);
}

export function testCheck(
  environment = "vps",
  overrides: Partial<RetentionCheck> = {},
): RetentionCheck {
  return {
    environment,
    signingKeys: TEST_SIGNING_KEYS,
    read: readerOf(sharedEntries),
    ...overrides,
  };
}
