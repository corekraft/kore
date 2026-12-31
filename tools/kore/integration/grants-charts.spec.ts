import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";
import { withoutSourceHeaders } from "./config/golden-source-headers-support.js";

const DEFAULT_GOLDEN =
  "tools/kore/integration/config/fixtures/grants-workload-default.golden.yaml";
const TLS_DIRECTORY = "/var/run/secrets/grants-tls";

interface Manifest {
  kind?: string;
  metadata?: { name?: string; namespace?: string };
  spec?: {
    secretName?: string;
    issuerRef?: { kind?: string; name?: string };
    dnsNames?: string[];
    ports?: { name?: string; port?: number; targetPort?: string | number }[];
    template?: {
      spec?: {
        containers?: {
          env?: { name: string; value?: string }[];
          livenessProbe?: { httpGet?: { scheme?: string } };
          readinessProbe?: { httpGet?: { scheme?: string } };
          volumeMounts?: {
            name: string;
            mountPath: string;
            readOnly?: boolean;
          }[];
        }[];
        volumes?: { name: string; secret?: { secretName?: string } }[];
      };
    };
  };
}

async function renderedWorkload(...args: string[]): Promise<string> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "grants-workload",
      join(repository.root, "apps/grants/charts/workload"),
      ...args,
    ],
    { capture: true },
  );
  return stdout;
}

async function manifests(...args: string[]): Promise<Manifest[]> {
  return parseAllDocuments(await renderedWorkload(...args))
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function manifest(manifests: Manifest[], kind: string): Manifest {
  const found = manifests.find(({ kind: foundKind }) => foundKind === kind);
  assert.ok(found, `the chart renders one ${kind}`);
  return found;
}

function documents(rendered: string, kind: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));
}

function singleDocument(rendered: string, kind: string): string {
  const [document] = documents(rendered, kind);
  assert.ok(document, `the chart renders one ${kind}`);
  return document;
}

function secretEnvVariable(variable: string, secret: string, key: string): RegExp {
  return new RegExp(
    `- name: ${variable}\\n\\s+valueFrom:\\n\\s+secretKeyRef:\\n\\s+name: ${secret}\\n\\s+key: ${key}\\n`,
  );
}

test("the grants migrate job runs the persistence migration main class", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  assert.match(job, /- "dev\.kore\.grants\.persistence\.MigrateKt"\n/);
});

test("the grants migrate job reads the database password only from the grants-db-app secret", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  assert.match(job, secretEnvVariable("PGPASSWORD", "grants-db-app", "password"));
  assert.doesNotMatch(job, /- name: PGPASSWORD\n\s+value:/);
});

test("the grants deployment mounts an empty directory at the temporary folder", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.match(deployment, /volumeMounts: \[\{name: tmp, mountPath: \/tmp\}\]/);
  assert.match(deployment, /volumes: \[\{name: tmp, emptyDir: \{\}\}\]/);
});

test("the grants deployment reads the datasource URL only from the grants-db-app secret", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.match(
    deployment,
    secretEnvVariable("SPRING_DATASOURCE_URL", "grants-db-app", "jdbc-uri"),
  );
});

test("with tls.issuer empty the grants workload renders byte for byte as main renders it and no Certificate", async () => {
  const repository = await loadRepository("local");
  const main = await readFile(join(repository.root, DEFAULT_GOLDEN), "utf8");
  const rendered = await renderedWorkload();

  assert.equal(withoutSourceHeaders(rendered), withoutSourceHeaders(main));
  assert.equal(documents(rendered, "Certificate").length, 0);
});

test("with tls.issuer set, the render has one grants-tls Certificate for the grants Service, issued by tls.issuer", async () => {
  const rendered = await renderedWorkload(
    "--namespace",
    "grants",
    "--set",
    "tls.issuer=kore-local-ca",
  );
  const certificates = documents(rendered, "Certificate");

  assert.equal(certificates.length, 1);
  const certificate = manifest(
    await manifests(
      "--namespace",
      "grants",
      "--set",
      "tls.issuer=kore-local-ca",
    ),
    "Certificate",
  );
  assert.equal(certificate.metadata?.name, "grants-tls");
  assert.equal(certificate.metadata?.namespace, "grants");
  assert.equal(certificate.spec?.secretName, "grants-tls");
  assert.deepEqual(certificate.spec?.issuerRef, {
    kind: "ClusterIssuer",
    name: "kore-local-ca",
  });
  assert.ok(
    certificate.spec?.dnsNames?.includes("grants.grants.svc"),
    "the Certificate names the grants Service host",
  );
});

test("with tls.issuer set, the grants container serves https from the grants-tls synchronised Secret, and each probe asks https", async () => {
  const deployment = manifest(
    await manifests("--set", "tls.issuer=kore-local-ca"),
    "Deployment",
  );
  const pod = deployment.spec?.template?.spec;
  const container = pod?.containers?.[0];
  const settings = Object.fromEntries(
    (container?.env ?? [])
      .filter(({ name }) => /SSL/.test(name))
      .map(({ name, value }) => [name, value]),
  );

  assert.deepEqual(settings, {
    SERVER_SSL_BUNDLE: "serving",
    SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_CERTIFICATE: `file:${TLS_DIRECTORY}/tls.crt`,
    SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_PRIVATEKEY: `file:${TLS_DIRECTORY}/tls.key`,
    SPRING_SSL_BUNDLE_PEM_SERVING_RELOADONUPDATE: "true",
  });
  assert.ok(
    container?.volumeMounts?.some(
      (mount) =>
        mount.name === "tls" &&
        mount.mountPath === TLS_DIRECTORY &&
        mount.readOnly === true,
    ),
    "the container mounts the grants-tls Secret read only",
  );
  assert.ok(
    pod?.volumes?.some(
      (volume) =>
        volume.name === "tls" && volume.secret?.secretName === "grants-tls",
    ),
    "the pod reads the grants-tls Secret",
  );
  assert.equal(container?.livenessProbe?.httpGet?.scheme, "HTTPS");
  assert.equal(container?.readinessProbe?.httpGet?.scheme, "HTTPS");
});

test("with tls.issuer set, the grants Service keeps its http port and gains the https port", async () => {
  const service = manifest(
    await manifests("--set", "tls.issuer=kore-local-ca"),
    "Service",
  );

  assert.equal(service.metadata?.name, "grants");
  assert.deepEqual(service.spec?.ports, [
    { name: "http", port: 8080, targetPort: "http" },
    { name: "https", port: 443, targetPort: "http" },
  ]);
});

test("the grants container mounts the grants-tls Secret read only, and the pod mounts no ServiceAccount token with or without tls.issuer", async () => {
  const withIssuer = await renderedWorkload("--set", "tls.issuer=kore-local-ca");
  const withoutIssuer = await renderedWorkload();
  const deployment = manifest(
    await manifests("--set", "tls.issuer=kore-local-ca"),
    "Deployment",
  );
  const pod = deployment.spec?.template?.spec;
  const container = pod?.containers?.[0];
  const mount = container?.volumeMounts?.find(
    ({ name, mountPath }) => name === "tls" && mountPath === TLS_DIRECTORY,
  );

  assert.ok(mount, "the container mounts the grants-tls Secret");
  assert.equal(mount.readOnly, true);
  assert.ok(
    pod?.volumes?.some(
      (volume) =>
        volume.name === "tls" && volume.secret?.secretName === "grants-tls",
    ),
    "the pod reads the grants-tls Secret",
  );
  for (const [state, rendered] of [
    ["tls.issuer set", withIssuer],
    ["tls.issuer empty", withoutIssuer],
  ] as const) {
    assert.doesNotMatch(
      rendered,
      /automountServiceAccountToken:\s*true/,
      `${state} mounts a ServiceAccount token automatically`,
    );
    assert.doesNotMatch(
      rendered,
      /\bprojected:/,
      `${state} has a projected volume`,
    );
    assert.doesNotMatch(
      rendered,
      /\bserviceAccountToken:/,
      `${state} has a ServiceAccount token volume`,
    );
  }
});

test("a tls.issuer that is not a ClusterIssuer name fails and names what to set", async () => {
  await assert.rejects(
    renderedWorkload("--set", "tls.issuer=Not_A_ClusterIssuer"),
    /tls\.issuer .*ClusterIssuer.*kore-local-ca/s,
  );
});
