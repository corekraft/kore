import { execFile } from "node:child_process";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  X509Certificate,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const chart = "infra/charts/platform-substrate-pools";
const signer = "podcertificate-controller-system";

interface Secret {
  metadata: { name: string; namespace: string };
  data: { pool: string; [entry: string]: string };
}

type Reply = (secret: Secret) => { status: number; message?: string };

async function createPools(reply: Reply = () => ({ status: 201 })) {
  const root = await findRoot();
  const script = await import(
    pathToFileURL(join(root, chart, "files/pools.mjs")).href
  );
  const sent: {
    method: string;
    url: string;
    authorization: string;
    secret: Secret;
  }[] = [];
  const lines: string[] = [];
  const done = script.createPools({
    token: "sa-token",
    log: (line: string) => lines.push(line),
    fetch: async (
      url: string,
      init: {
        method: string;
        headers: Record<string, string>;
        body: string;
      },
    ) => {
      const secret = JSON.parse(init.body) as Secret;
      sent.push({
        method: init.method,
        url,
        authorization: init.headers.authorization!,
        secret,
      });
      const { status, message } = reply(secret);
      return { status, json: async () => ({ message }) };
    },
  });
  const error = await done.then(
    () => undefined,
    (cause: Error) => cause.message,
  );
  return { sent, lines, error };
}

const poolOf = (secret: Secret) =>
  JSON.parse(Buffer.from(secret.data.pool, "base64").toString());

const privateKeyOf = (pkcs8: string) =>
  createPrivateKey({
    key: Buffer.from(pkcs8, "base64"),
    format: "der",
    type: "pkcs8",
  });

const spki = (key: ReturnType<typeof createPublicKey>) =>
  key.export({ format: "der", type: "spki" });

test("creates the three signer pools and the two actor identity pools with the token of the Job", async () => {
  const { sent, lines } = await createPools();
  const secrets = (namespace: string) =>
    `https://kubernetes.default.svc/api/v1/namespaces/${namespace}/secrets`;
  expect(sent.map(({ url, secret }) => [url, secret.metadata.name])).toEqual([
    [secrets(signer), "service-dns-ca-pool"],
    [secrets(signer), "pod-identity-ca-pool"],
    [secrets(signer), "postgres-ca-pool"],
    [secrets("ate-system"), "actor-id-jwt-pool"],
    [secrets("ate-system"), "actor-id-ca-pool"],
  ]);
  expect(new Set(sent.map((s) => s.authorization))).toEqual(
    new Set(["Bearer sa-token"]),
  );
  expect(lines).toEqual([
    `created ${signer}/service-dns-ca-pool`,
    `created ${signer}/pod-identity-ca-pool`,
    `created ${signer}/postgres-ca-pool`,
    "created ate-system/actor-id-jwt-pool",
    "created ate-system/actor-id-ca-pool",
  ]);
});

test("each CA pool holds one active self-signed Ed25519 CA for one year, in the format of the signer", async () => {
  const pools = (await createPools()).sent.slice(0, 3);
  const subjects = pools.map(({ secret }) => {
    const pool = poolOf(secret);
    expect(pool.ActiveForSigning).toBe("1");
    expect(pool.CAs).toHaveLength(1);
    const [ca] = pool.CAs;
    expect(ca.ID).toBe("1");
    const certificate = new X509Certificate(
      Buffer.from(ca.RootCertificateDER, "base64"),
    );
    expect(certificate.ca).toBe(true);
    expect(certificate.publicKey.asymmetricKeyType).toBe("ed25519");
    expect(certificate.verify(certificate.publicKey)).toBe(true);
    expect(spki(certificate.publicKey)).toEqual(
      spki(createPublicKey(privateKeyOf(ca.SigningKeyPKCS8))),
    );
    const days =
      (Date.parse(certificate.validTo) - Date.parse(certificate.validFrom)) /
      86_400_000;
    expect(days).toBe(365);
    return certificate.subject;
  });
  expect(new Set(subjects).size).toBe(3);
});

test("the JWT pool holds one active ES256 key, named by the SHA-256 of its public key", async () => {
  const pool = poolOf((await createPools()).sent[3]!.secret);
  const [authority] = pool.Authorities;
  const publicKey = createPublicKey(privateKeyOf(authority.SigningKeyPKCS8));
  expect(publicKey.asymmetricKeyDetails?.namedCurve).toBe("prime256v1");
  expect(authority.Algorithm).toBe("ES256");
  expect(authority.ID).toBe(
    createHash("sha256").update(spki(publicKey)).digest("base64url"),
  );
  expect(pool.ActiveForSigning).toBe(authority.ID);
  expect(pool.Authorities).toHaveLength(1);
});

test("the actor identity CA Secret holds an ECDSA P-256 CA pool and, apart from it, the root certificate alone", async () => {
  const { sent } = await createPools();
  const { data } = sent[4]!.secret;
  expect(Object.keys(data).sort()).toEqual(["ca.crt", "pool"]);
  const pool = poolOf(sent[4]!.secret);
  expect(pool.ActiveForSigning).toBe("1");
  expect(pool.CAs).toHaveLength(1);
  const [ca] = pool.CAs;
  const root = new X509Certificate(
    Buffer.from(ca.RootCertificateDER, "base64"),
  );
  expect(root.ca).toBe(true);
  expect(root.publicKey.asymmetricKeyDetails?.namedCurve).toBe("prime256v1");
  expect(root.verify(root.publicKey)).toBe(true);
  expect(spki(root.publicKey)).toEqual(
    spki(createPublicKey(privateKeyOf(ca.SigningKeyPKCS8))),
  );
  const days =
    (Date.parse(root.validTo) - Date.parse(root.validFrom)) / 86_400_000;
  expect(days).toBe(365);
  const published = Buffer.from(data["ca.crt"]!, "base64").toString();
  expect(published).toBe(root.toString());
  expect(published).not.toContain("PRIVATE KEY");
  expect(sent.slice(0, 4).map((s) => Object.keys(s.secret.data))).toEqual(
    Array(4).fill(["pool"]),
  );
});

test("keeps each Secret that exists, and sends no request but the five creates", async () => {
  const { sent, lines } = await createPools(() => ({ status: 409 }));
  expect(sent.map(({ method }) => method)).toEqual(Array(5).fill("POST"));
  expect(lines).toEqual([
    `kept ${signer}/service-dns-ca-pool`,
    `kept ${signer}/pod-identity-ca-pool`,
    `kept ${signer}/postgres-ca-pool`,
    "kept ate-system/actor-id-jwt-pool",
    "kept ate-system/actor-id-ca-pool",
  ]);
});

test("a run after a partial run keeps what it made and creates the rest", async () => {
  const cluster = new Map<string, string>();
  const store = (failOn?: string) => (secret: Secret) => {
    const { name } = secret.metadata;
    if (name === failOn) {
      return { status: 500 };
    }
    if (cluster.has(name)) {
      return { status: 409 };
    }
    cluster.set(name, secret.data.pool);
    return { status: 201 };
  };
  await createPools(store("postgres-ca-pool"));
  const first = new Map(cluster);
  const { lines } = await createPools(store());
  expect(lines.map((line) => line.split(" ")[0])).toEqual([
    "kept",
    "kept",
    "created",
    "created",
    "created",
  ]);
  for (const [name, pool] of first) {
    expect(cluster.get(name)).toBe(pool);
  }
});

const refused = `the cluster refused the create of Secret ${signer}/service-dns-ca-pool with status`;

test.each([
  [
    403,
    `check that the Role substrate-pools in ${signer} lets the Job create Secrets`,
  ],
  [404, `check that the namespace ${signer} exists`],
  [500, "fix that cause"],
])(
  "a create refused with status %i names the Secret, the cause and the next step",
  async (status, step) => {
    const { error } = await createPools(() => ({ status, message: "why" }));
    expect(error).toBe(
      `${refused} ${status}: why; ${step}, then run \`kore platform up --environment <environment>\` again, which keeps each Secret that exists`,
    );
  },
);

test("an error message of the cluster that repeats the pool does not print it", async () => {
  const { error, sent } = await createPools((secret) => ({
    status: 422,
    message: `bad value ${secret.data.pool}`,
  }));
  expect(error).toContain("bad value <redacted>");
  expect(error).not.toContain(sent[0]!.secret.data.pool);
});

async function manifests() {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate-pools",
    join(root, chart),
    "--namespace",
    signer,
  ]);
  return parseAllDocuments(stdout).map((d) => d.toJS());
}

test("the Job can only create Secrets, and only where a pool lives", async () => {
  const rendered = await manifests();
  const roles = rendered.filter((m) => m.kind.endsWith("Role"));
  expect(roles.map((r) => [r.kind, r.metadata.namespace, r.rules])).toEqual(
    [signer, "ate-system"].map((namespace) => [
      "Role",
      namespace,
      [{ apiGroups: [""], resources: ["secrets"], verbs: ["create"] }],
    ]),
  );
});

test("the Job runs the scripts of the chart after each install and upgrade", async () => {
  const rendered = await manifests();
  const root = await findRoot();
  const { data } = rendered.find((m) => m.kind === "ConfigMap");
  expect(Object.keys(data).sort()).toEqual(["main.mjs", "pools.mjs"]);
  for (const [file, text] of Object.entries(data)) {
    expect((text as string).trim()).toBe(
      (await readFile(join(root, chart, "files", file), "utf8")).trim(),
    );
  }
  const job = rendered.find((m) => m.kind === "Job");
  expect(job.metadata.name).toBe("substrate-pools");
  expect(job.metadata.annotations["helm.sh/hook"]).toBe(
    "post-install,post-upgrade",
  );
  expect(job.metadata.annotations["helm.sh/hook-output-log-policy"]).toBe(
    "hook-failed",
  );
  const { backoffLimit, activeDeadlineSeconds } = job.spec;
  const delays = 10 * (2 ** backoffLimit - 1);
  expect(delays).toBeLessThan(activeDeadlineSeconds / 2);
  expect(activeDeadlineSeconds).toBeLessThan(5 * 60);
  expect(job.spec.template.spec.containers[0].args).toEqual([
    "/script/main.mjs",
  ]);
});
