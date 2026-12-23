import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  X509Certificate,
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

const p256Keys = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const ed25519 = {
  keys: () => generateKeyPairSync("ed25519"),
  algorithm: sequence(oid("2b6570")),
  digest: null,
};
const ecdsaP256 = {
  keys: p256Keys,
  algorithm: sequence(oid("2a8648ce3d040302")),
  digest: "sha256",
};

function selfSignedCa({ algorithm, digest }, publicKey, privateKey) {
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
    algorithm,
    name,
    sequence(time(from), time(until)),
    name,
    publicKeyInfo,
    der(0xa3, extensions),
  );
  const signature = sign(digest, unsigned, privateKey);
  return sequence(unsigned, algorithm, der(0x03, Buffer.from([0]), signature));
}

function caPool(kind) {
  const { publicKey, privateKey } = kind.keys();
  const certificate = selfSignedCa(kind, publicKey, privateKey);
  const ca = {
    ID: "1",
    SigningKeyPKCS8: pkcs8(privateKey),
    RootCertificateDER: certificate.toString("base64"),
  };
  return {
    pool: JSON.stringify({ CAs: [ca], ActiveForSigning: ca.ID }),
    certificate: new X509Certificate(certificate).toString(),
  };
}

const signerPool = () => ({ pool: caPool(ed25519).pool });

function actorCaPool() {
  const { pool, certificate } = caPool(ecdsaP256);
  return { pool, "ca.crt": certificate };
}

function jwtPool() {
  const { publicKey, privateKey } = p256Keys();
  const authority = {
    ID: sha256(spki(publicKey)).toString("base64url"),
    Algorithm: "ES256",
    SigningKeyPKCS8: pkcs8(privateKey),
  };
  const active = authority.ID;
  return {
    pool: JSON.stringify({
      Authorities: [authority],
      ActiveForSigning: active,
    }),
  };
}

const randomHex = (bytes) => randomBytes(bytes).toString("hex");
const keyPair = () => ({
  accessKey: randomHex(10),
  secretKey: randomHex(20),
});

const goldenBucket = "ate-golden";

function storeKeys(atespace) {
  const writer = keyPair();
  const reader = keyPair();
  const tags = `${goldenBucket}/atespaces/${atespace}/tags/*`;
  const identities = (writerActions) =>
    JSON.stringify({
      identities: [
        {
          name: "substrate-writer",
          credentials: [writer],
          actions: writerActions.map((action) => `${action}:${goldenBucket}`),
        },
        {
          name: "golden-digest-reader",
          credentials: [reader],
          actions: [`Read:${tags}`, `List:${tags}`],
        },
      ],
    });
  return {
    "s3-closed.json": identities(["Read", "List"]),
    "s3-open.json": identities(["Read", "List", "Write", "Tagging"]),
    "writer-access-key-id": writer.accessKey,
    "writer-secret-access-key": writer.secretKey,
    "reader-access-key-id": reader.accessKey,
    "reader-secret-access-key": reader.secretKey,
  };
}

const pools = [
  [signer, "service-dns-ca-pool", signerPool],
  [signer, "pod-identity-ca-pool", signerPool],
  [signer, "postgres-ca-pool", signerPool],
  ["ate-system", "actor-id-jwt-pool", jwtPool],
  ["ate-system", "actor-id-ca-pool", actorCaPool],
  ["ate-system", "ate-golden-store", storeKeys],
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

function redacted(message, values) {
  return [...values]
    .sort((a, b) => b.length - a.length)
    .reduce((text, value) => text.replaceAll(value, "<redacted>"), message);
}

export async function createPools({ fetch, token, atespace, log }) {
  if (!/^[a-z0-9-]+$/.test(atespace ?? "")) {
    throw new Error(
      `the atespace "${atespace}" is not one fixed name; set the value store.atespace of the chart platform-substrate-pools to the atespace of the sandbox template (lower-case letters, digits and hyphens)`,
    );
  }
  for (const [namespace, name, make] of pools) {
    const made = make(atespace);
    const data = Object.fromEntries(
      Object.entries(made).map(([entry, value]) => [
        entry,
        Buffer.from(value).toString("base64"),
      ]),
    );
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
        data,
      }),
    });
    const { status } = response;
    const exists = status === 409;
    if (!exists && !(status >= 200 && status < 300)) {
      const { message = "no message" } = await response
        .json()
        .catch(() => ({}));
      const cause = redacted(message, [
        ...Object.values(data),
        ...Object.values(made),
      ]);
      throw new Error(
        `the cluster refused the create of Secret ${namespace}/${name} with status ${status}: ${cause}; ${nextStep(status, namespace)}, then run \`kore platform up --environment <environment>\` again, which keeps each Secret that exists`,
      );
    }
    log(`${exists ? "kept" : "created"} ${namespace}/${name}`);
  }
}
