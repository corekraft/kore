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
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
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
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEerE3GVZdT8CLqxGT5mqpxQNArwEG
8wNuTvGgMyorITvra+ngCoToGj18AwBe5qMaPTrpbsvHVQR82ldve71dLA==
-----END PUBLIC KEY-----
`;
const CONTRACT_SIGNATURE =
  "MEUCIQDiJecyMmOX0AVSf3tam+C//k1vpBaPbIqrTUB315igSQIgTXV90J0a1r9dPnpczOtGPAf+O9QYKmIKozBH4hOXNf0=";
const CONTRACT_RAW_SIGNATURE =
  "MEUCIQCl4gltpiCNIVuqIvjEkgI5bp5CtWv07r2JotxrKN7ozAIgR1S5cPh8FTYcHTt0WQleuLHpc6usrPb0qHecl80HHQU=";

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

test("the job signs the lower-case hex SHA-256 of the exact manifest bytes with ECDSA P-256 and SHA-256, so the fixed signature verifies and a changed byte or a signature over the raw manifest bytes does not", () => {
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
    check(CONTRACT_MANIFEST, CONTRACT_SHA256, CONTRACT_RAW_SIGNATURE),
  ).toThrow(SignatureRefusedError);
});

function p1363FromDer(derBase64: string): string {
  const der = Buffer.from(derBase64, "base64");
  if (der[0] !== 0x30) {
    throw new Error("the fixed signature is not a DER sequence");
  }
  let offset = der[1]! < 0x80 ? 2 : 2 + (der[1]! & 0x7f);
  const integer = (): Buffer => {
    if (der[offset] !== 0x02) {
      throw new Error("the fixed signature has no DER integer");
    }
    const length = der[offset + 1]!;
    const bytes = der.subarray(offset + 2, offset + 2 + length);
    offset += 2 + length;
    return bytes;
  };
  const padded = (bytes: Buffer): Buffer => {
    const value = bytes[0] === 0x00 ? bytes.subarray(1) : bytes;
    if (value.length > 32) {
      throw new Error("the fixed signature component is wider than P-256");
    }
    return Buffer.concat([Buffer.alloc(32 - value.length), value]);
  };
  const r = padded(integer());
  const s = padded(integer());
  return Buffer.concat([r, s]).toString("base64");
}

test("a signature in the IEEE P1363 r||s form is refused, never accepted as DER", () => {
  const p1363 = p1363FromDer(CONTRACT_SIGNATURE);
  expect(Buffer.from(p1363, "base64")).toHaveLength(64);
  expect(() =>
    verifySignedManifest(
      {
        key: KEY,
        bytes: CONTRACT_MANIFEST,
        signature: contractSignature(CONTRACT_SHA256, p1363),
      },
      "vps",
      contractKeys,
    ),
  ).toThrow(
    `the signature of ${SIG_KEY} does not verify with the key backup-contract version 1; nothing was decrypted. Pick another backup, or check that the backup job signs with the key that the list holds`,
  );
});

test("a public key that is not an EC P-256 key is refused, naming the key and the fix", () => {
  const wrongCurve = generateKeyPairSync("ec", { namedCurve: "secp384r1" });
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signature = signatureText("backup-bad", 1, MANIFEST, vps.privateKey);
  for (const publicKey of [
    wrongCurve.publicKey.export({ type: "spki", format: "pem" }).toString(),
    rsa.publicKey.export({ type: "spki", format: "pem" }).toString(),
  ]) {
    const list: SigningKeyList = {
      vps: [{ name: "backup-bad", version: 1, publicKey }],
    };
    expect(verifying(signature, MANIFEST, "vps", list)).toThrow(
      "the public key of backup-bad version 1 in the signing key list of vps is not an EC P-256 public key",
    );
  }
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
