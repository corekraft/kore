import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";

const signer = "podcertificate-controller-system";
const api = "https://kubernetes.default.svc/api/v1";
const yearOfMillis = 365 * 24 * 60 * 60 * 1000;

const der = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  const size = body.length.toString(16);
  const hex = size.padStart(size.length + (size.length % 2), "0");
  const length =
    body.length < 128
      ? [body.length]
      : [128 + hex.length / 2, ...Buffer.from(hex, "hex")];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
};
const sequence = (...parts) => der(0x30, ...parts);
const oid = (hex) => der(0x06, Buffer.from(hex, "hex"));
const yes = der(0x01, Buffer.from([0xff]));
const ed25519 = sequence(oid("2b6570"));
const time = (date) =>
  der(
    0x17,
    Buffer.from(
      date
        .toISOString()
        .replace(/[-:T]|\.\d+/g, "")
        .slice(2),
    ),
  );
const extension = (id, value, ...critical) =>
  sequence(oid(id), ...critical, der(0x04, value));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest();
const pkcs8 = (key) =>
  key.export({ format: "der", type: "pkcs8" }).toString("base64");
const spki = (key) => key.export({ format: "der", type: "spki" });

function selfSignedCa(publicKey, privateKey) {
  const commonName = randomBytes(16).toString("hex");
  const name = sequence(
    der(0x31, sequence(oid("550403"), der(0x0c, Buffer.from(commonName)))),
  );
  const serial = randomBytes(16);
  serial[0] = (serial[0] & 0x3f) | 0x40;
  const from = new Date(Math.floor(Date.now() / 1000) * 1000);
  const until = new Date(from.getTime() + yearOfMillis);
  const publicKeyInfo = spki(publicKey);
  const extensions = sequence(
    extension("551d13", sequence(yes), yes),
    extension("551d0f", der(0x03, Buffer.from([0x02, 0x84])), yes),
    extension("551d0e", der(0x04, sha256(publicKeyInfo).subarray(0, 20))),
  );
  const unsigned = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, serial),
    ed25519,
    name,
    sequence(time(from), time(until)),
    name,
    publicKeyInfo,
    der(0xa3, extensions),
  );
  const signature = sign(null, unsigned, privateKey);
  return sequence(unsigned, ed25519, der(0x03, Buffer.from([0]), signature));
}

function caPool() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const certificate = selfSignedCa(publicKey, privateKey);
  const ca = {
    ID: "1",
    SigningKeyPKCS8: pkcs8(privateKey),
    RootCertificateDER: certificate.toString("base64"),
  };
  return { CAs: [ca], ActiveForSigning: ca.ID };
}

function jwtPool() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const authority = {
    ID: sha256(spki(publicKey)).toString("base64url"),
    Algorithm: "ES256",
    SigningKeyPKCS8: pkcs8(privateKey),
  };
  return { Authorities: [authority], ActiveForSigning: authority.ID };
}

const pools = [
  [signer, "service-dns-ca-pool", caPool],
  [signer, "pod-identity-ca-pool", caPool],
  [signer, "postgres-ca-pool", caPool],
  ["ate-system", "actor-id-jwt-pool", jwtPool],
];

function nextStep(status, namespace) {
  if (status === 403) {
    return `check that the Role substrate-pools in ${namespace} lets the Job create Secrets`;
  }
  if (status === 404) {
    return `check that the namespace ${namespace} exists`;
  }
  return "fix that cause";
}

export async function createPools({ fetch, token, log }) {
  for (const [namespace, name, make] of pools) {
    const pool = Buffer.from(JSON.stringify(make())).toString("base64");
    const response = await fetch(`${api}/namespaces/${namespace}/secrets`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name, namespace },
        type: "Opaque",
        data: { pool },
      }),
    });
    const { status } = response;
    const exists = status === 409;
    if (!exists && !(status >= 200 && status < 300)) {
      const { message = "no message" } = await response
        .json()
        .catch(() => ({}));
      const cause = message.replaceAll(pool, "<redacted>");
      throw new Error(
        `the cluster refused the create of Secret ${namespace}/${name} with status ${status}: ${cause}; ${nextStep(status, namespace)}, then run \`kore platform up --environment <environment>\` again, which keeps each Secret that exists`,
      );
    }
    log(`${exists ? "kept" : "created"} ${namespace}/${name}`);
  }
}
