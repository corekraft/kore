import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { expect, test } from "vitest";
import { sha256 } from "./export-manifest.js";
import {
  SignatureRefusedError,
  verifySignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";

const MANIFEST = '{"version":1,"contents":{"database":"app"}}';
const KEY = "vps/golden-path/pg-main/app/2026-12-29T04-05-06Z.manifest.json";
const SIG_KEY = `${KEY}.sig`;

function madeUpPair(): {
  publicKey: string;
  privateKey: KeyObject;
} {
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    publicKey: pair.publicKey
      .export({ type: "spki", format: "pem" })
      .toString(),
    privateKey: pair.privateKey,
  };
}

const vps = madeUpPair();
const other = madeUpPair();

function signatureText(
  keyName: string,
  keyVersion: number,
  manifest: string,
  privateKey: KeyObject,
): string {
  const digest = sha256(manifest);
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(digest),
    privateKey,
  ).toString("base64");
  return JSON.stringify({
    keyName,
    keyVersion,
    manifestSha256: digest,
    signature,
  });
}

const keys: SigningKeyList = {
  vps: [{ name: "backup-vps", version: 2, publicKey: vps.publicKey }],
  "kore-nonprod": [
    { name: "backup-nonprod", version: 1, publicKey: other.publicKey },
  ],
};

function verifying(
  signature: string | undefined,
  manifest = MANIFEST,
  environment = "vps",
  list: SigningKeyList = keys,
): () => void {
  return () =>
    verifySignedManifest(
      { key: KEY, bytes: manifest, signature },
      environment,
      list,
    );
}

test("a manifest whose signature the listed key of its environment made is accepted", () => {
  const signature = signatureText("backup-vps", 2, MANIFEST, vps.privateKey);
  expect(verifying(signature)).not.toThrow();
});

test("a signature file that is missing is refused with the reason and the object key", () => {
  expect(verifying(undefined)).toThrow(SignatureRefusedError);
  expect(verifying(undefined)).toThrow(
    `the signature file ${SIG_KEY} is missing beside its manifest`,
  );
});

test("a signature file that does not parse is refused", () => {
  expect(verifying("not json")).toThrow(
    `the signature file ${SIG_KEY} does not parse`,
  );
});

test("a manifest that changed by one byte after signing is refused as changed, before the key is looked up", () => {
  const signature = signatureText("backup-vps", 2, MANIFEST, vps.privateKey);
  const changed = MANIFEST.replace("1", "2");
  expect(verifying(signature, changed)).toThrow(
    `the manifest ${KEY} changed after it was signed`,
  );
});

test("a signature that does not verify with the listed key is refused", () => {
  const signature = signatureText("backup-vps", 2, MANIFEST, other.privateKey);
  expect(verifying(signature)).toThrow(
    `the signature of ${SIG_KEY} does not verify with the key backup-vps version 2`,
  );
});

test("a key of another environment is refused with the name of that environment", () => {
  const signature = signatureText(
    "backup-nonprod",
    1,
    MANIFEST,
    other.privateKey,
  );
  expect(verifying(signature, MANIFEST, "vps")).toThrow(
    "the key backup-nonprod version 1 is a key of another environment (kore-nonprod), not of vps",
  );
});

test("a key name that no list holds is refused as not in the list of its environment", () => {
  const signature = signatureText(
    "backup-unknown",
    1,
    MANIFEST,
    vps.privateKey,
  );
  expect(verifying(signature)).toThrow(
    "the key backup-unknown version 1 is not in the signing key list of vps",
  );
});

test("an older key version that stays in the list verifies", () => {
  const listWithOlder: SigningKeyList = {
    vps: [
      { name: "backup-vps", version: 1, publicKey: vps.publicKey },
      { name: "backup-vps", version: 2, publicKey: vps.publicKey },
    ],
  };
  const signature = signatureText("backup-vps", 1, MANIFEST, vps.privateKey);
  expect(verifying(signature, MANIFEST, "vps", listWithOlder)).not.toThrow();
});
