import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import type { SigningKeyList } from "../src/cluster/index.js";

export const MANIFEST_SUFFIX = ".manifest.json";
export const SIGNATURE_SUFFIX = ".sig";

function sha256(contents: string | Buffer): string {
  return createHash("sha256").update(contents).digest("hex");
}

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

export const keys: SigningKeyList = {
  vps: [
    { name: "backup-vps", version: 1, publicKey: listed.publicKey },
    { name: "backup-vps", version: 2, publicKey: rotated.publicKey },
  ],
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
