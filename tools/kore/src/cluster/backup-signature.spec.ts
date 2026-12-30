import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { expect, test } from "vitest";
import { sha256, SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  SignatureRefusedError,
  verifySignedManifest,
  type SigningKeyList,
} from "./backup-signature.js";

const MANIFEST = '{"version":1,"contents":{"database":"app"}}';
const KEY =
  "vps/golden-path/pg-main/app/2026-12-29T04-05-06Z.sql.age.manifest.json";
const SIG_KEY = `${KEY}${SIGNATURE_SUFFIX}`;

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

const CONTRACT_MANIFEST =
  '{"version":1,"environment":"vps","contents":{"database":"app"}}';
const CONTRACT_SHA256 =
  "0732debe1504b75ba4317cb246d89f13b801f71d75514c3067295f280fc46418";
const CONTRACT_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAywqVgtoj2pQh/0npmBqj
C3PH3s6RwvruOy93KIqsfMlSxBmnNi8/Yp44f/0bPlTAspRJ5akRXhStUsfpPAzY
aJxAhd0x7ld8/R0SFpBCGXLrVP1tB/nKG8vi6Ry8atY9+ttWrCYROFdnJdXvHRfF
zKz+AMiC7PHhMWFy2Go7Ve+Bd0OzuDwMi0rcHXcmXkJXHGl7THpw1DNNinZtQiN3
SN8QolVMSH3M449R22uY9LSEdD3UFwaNbbBLtfDuR54P07k2mxgGRVboI/wP4Kme
JoA1rWMUngIFqzFGjRLDjIXjHBN6yA99FrRJDYhytTea2IiHPrHzAdMiuATewGKv
AwIDAQAB
-----END PUBLIC KEY-----
`;
const CONTRACT_SIGNATURE =
  "bYBWe5E8It8ZcbEhPfzFYol6fsYXCOggdR0Uuv6RfQh1RD/UMkL0k1Wc9y2pnEIp4pVSSJiZRaGQP+JtV53iTzkeE8QVlZ0mOxpDguOTx7tEZwhcGLqXvP45GJIqCtRwwFMvtlcaJkeejJGoLcN/P6xBz7eXGAm17PcERoazbhBxAZ1z1d0wEVCq+pZ7Hg/ldHYX+DPtEZCERH47w1WwxhExbpskDIu124YVpV5IwvsIe3eEaCDGJeSiogxjLTgSBHFhqMw7Ll2vWax47qMY6q62pS4DnNwBpntmCMSpnbluD/RCHvwFZVsSJDVHjBWlpL1VKYZL1GSJnOKFNGTj4g==";
const CONTRACT_PSS_SIGNATURE =
  "kOfpUKXAD9fw5r+CA+oAW6MZ6L0Sqc/UA/f8ZSjm20bEZtOxZbFuMGHMrLIkbw480GqVD4x2uKbk5nK8ffBI6auKpXAIpsaRK0VElBEvdMjtyWPx+zDVqWHuhK8dHoSC+SMYIL8FnwTLq6AqHuYpJoxXCt5mjmp1+PrFlD9kLQx4f35Vdg0Z8E8QHHF2OcFI+tr0ostZbIzEadUuAeRdUwcEU5uAPFuji5C99S8GQTCBn0Eo0AsBv7Hy+PrqSDajGQKwoKYPUwEdT1FETG4ocnZjXmDFms0uDjyGxAWb0wsvBVUXXzV/1hIyfwXwyRqsnb4kmU+NAh3N9eE07/gLgg==";

function contractSignature(manifestSha256: string, signature: string): string {
  return JSON.stringify({
    keyName: "backup-contract",
    keyVersion: 1,
    manifestSha256,
    signature,
  });
}

const contractKeys: SigningKeyList = {
  vps: [
    { name: "backup-contract", version: 1, publicKey: CONTRACT_PUBLIC_KEY },
  ],
};

test("the job signs the lower-case hex SHA-256 of the exact manifest bytes with RSA-SHA256 and PKCS#1 v1.5, so the fixed signature verifies and a changed byte or a PSS signature does not", () => {
  expect(sha256(CONTRACT_MANIFEST)).toBe(CONTRACT_SHA256);
  expect(CONTRACT_SHA256).toMatch(/^[0-9a-f]{64}$/);
  const check = (
    bytes: string,
    manifestSha256: string,
    signature: string,
  ): void =>
    verifySignedManifest(
      {
        key: KEY,
        bytes,
        signature: contractSignature(manifestSha256, signature),
      },
      "vps",
      contractKeys,
    );
  expect(() =>
    check(CONTRACT_MANIFEST, CONTRACT_SHA256, CONTRACT_SIGNATURE),
  ).not.toThrow();
  const changed = CONTRACT_MANIFEST.replace("vps", "vpS");
  expect(changed).not.toBe(CONTRACT_MANIFEST);
  expect(() => check(changed, sha256(changed), CONTRACT_SIGNATURE)).toThrow(
    SignatureRefusedError,
  );
  expect(() =>
    check(CONTRACT_MANIFEST, CONTRACT_SHA256, CONTRACT_PSS_SIGNATURE),
  ).toThrow(SignatureRefusedError);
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
