import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

const DEFAULT_GOLDEN =
  "tools/kore/integration/config/fixtures/grants-workload-default.golden.yaml";
const TLS_DIRECTORY = "/var/run/secrets/grants-tls";

function withoutSourceHeaders(rendered: string): string {
  return rendered.replace(/^# Source: .*\n/gm, "");
}

interface Manifest {
  apiVersion?: string;
  kind?: string;
  automountServiceAccountToken?: boolean;
  metadata?: { name?: string; namespace?: string };
  spec?: {
    secretName?: string;
    ports?: { name?: string; port?: number; targetPort?: string | number }[];
    template?: {
      spec?: {
        automountServiceAccountToken?: boolean;
        containers?: {
          env?: { name: string; value?: string }[];
          ports?: { name: string; containerPort: number }[];
          livenessProbe?: { httpGet?: { scheme?: string } };
          readinessProbe?: { httpGet?: { scheme?: string } };
          volumeMounts?: {
            name: string;
            mountPath: string;
            readOnly?: boolean;
          }[];
        }[];
        volumes?: {
          name: string;
          emptyDir?: object;
          secret?: { secretName?: string; optional?: boolean };
        }[];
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
    .filter((value): value is Manifest => value !== null);
}

function manifest(objects: Manifest[], kind: string): Manifest {
  const found = objects.find(({ kind: foundKind }) => foundKind === kind);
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
  const deployment = manifest(await manifests(), "Deployment");
  const pod = deployment.spec?.template?.spec;

  assert.ok(
    pod?.containers?.[0]?.volumeMounts?.some(
      (mount) => mount.name === "tmp" && mount.mountPath === "/tmp",
    ),
  );
  assert.ok(
    pod?.volumes?.some(
      (volume) => volume.name === "tmp" && volume.emptyDir !== undefined,
    ),
  );
});

test("the grants deployment reads the datasource URL only from the grants-db-app secret", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.match(
    deployment,
    secretEnvVariable("SPRING_DATASOURCE_URL", "grants-db-app", "jdbc-uri"),
  );
});

test("the grants workload renders byte for byte as its checked-in golden and renders no cert-manager object", async () => {
  const repository = await loadRepository("local");
  const golden = await readFile(join(repository.root, DEFAULT_GOLDEN), "utf8");
  const rendered = await renderedWorkload();

  assert.equal(withoutSourceHeaders(rendered), withoutSourceHeaders(golden));
  assert.doesNotMatch(
    rendered,
    /^kind: (Certificate|CertificateRequest|Issuer|ClusterIssuer)$/m,
  );
  for (const object of await manifests()) {
    assert.ok(
      !(object.apiVersion ?? "").startsWith("cert-manager.io/"),
      `the app chart renders cert-manager object ${object.kind ?? "unknown"}`,
    );
  }
});

test("the grants container serves https from the grants-tls synchronised Secret, and each probe asks https", async () => {
  const deployment = manifest(await manifests(), "Deployment");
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
  assert.equal(container?.livenessProbe?.httpGet?.scheme, "HTTPS");
  assert.equal(container?.readinessProbe?.httpGet?.scheme, "HTTPS");
});

test("the grants Service exposes only port 443 mapped to the container port", async () => {
  const service = manifest(await manifests(), "Service");
  const deployment = manifest(await manifests(), "Deployment");
  const container = deployment.spec?.template?.spec?.containers?.[0];

  assert.equal(service.metadata?.name, "grants");
  assert.deepEqual(service.spec?.ports, [
    { name: "https", port: 443, targetPort: "http" },
  ]);
  assert.deepEqual(container?.ports, [{ name: "http", containerPort: 8080 }]);
});

test("the grants container mounts the grants-tls Secret read only, and the pod mounts no ServiceAccount token", async () => {
  const rendered = await renderedWorkload();
  const deployment = manifest(await manifests(), "Deployment");
  const pod = deployment.spec?.template?.spec;
  const container = pod?.containers?.[0];
  const mount = container?.volumeMounts?.find(
    ({ name, mountPath }) => name === "tls" && mountPath === TLS_DIRECTORY,
  );

  assert.ok(mount, "the container mounts the grants-tls Secret");
  assert.equal(mount.readOnly, true);
  assert.deepEqual(
    pod?.volumes?.find(({ name }) => name === "tls"),
    { name: "tls", secret: { secretName: "grants-tls" } },
  );
  assert.equal(
    manifest(await manifests(), "ServiceAccount").automountServiceAccountToken,
    false,
  );
  assert.equal(pod?.automountServiceAccountToken, false);
  assert.doesNotMatch(rendered, /automountServiceAccountToken:\s*true/);
  assert.doesNotMatch(rendered, /\bprojected:/);
  assert.doesNotMatch(rendered, /\bserviceAccountToken:/);
});

