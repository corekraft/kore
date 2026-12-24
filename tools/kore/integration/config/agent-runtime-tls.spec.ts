import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const namespace = "agent-runtime--nonprod";
const directory = "/var/run/secrets/agent-runtime-tls";
const issuer = ["--set", "tls.issuer=kore-local-ca"];
const issued = [...issuer, "--set", "features.agent-runtime-service=true"];

interface Probe {
  httpGet: { scheme?: string };
}

interface Manifest {
  kind: string;
  spec: {
    template: {
      spec: {
        containers: {
          env: { name: string; value?: string }[];
          livenessProbe: Probe;
          readinessProbe: Probe;
          volumeMounts: { name: string; mountPath: string }[];
        }[];
        volumes: { name: string; secret?: { secretName: string } }[];
      };
    };
  };
}

async function chart(...args: string[]): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    "--namespace",
    namespace,
    ...args,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function pod(manifests: Manifest[]) {
  return manifests.find(({ kind }) => kind === "Deployment")!.spec.template.spec;
}

function serverSettings(manifests: Manifest[]): Record<string, string> {
  return Object.fromEntries(
    pod(manifests)
      .containers[0]!.env.filter(({ name }) => /SSL/.test(name))
      .map(({ name, value }) => [name, value!]),
  );
}

test("with no certificate issuer, the service serves plain HTTP and asks for no certificate", async () => {
  const manifests = await chart();

  expect(manifests.map(({ kind }) => kind)).not.toContain("Certificate");
  expect(serverSettings(manifests)).toEqual({});
  expect(pod(manifests).volumes.map(({ name }) => name)).not.toContain("tls");
  expect(pod(manifests).containers[0]!.readinessProbe.httpGet.scheme).toBe(
    undefined,
  );
});

test("with the service flag off, a certificate issuer changes nothing", async () => {
  const off = ["--set", "features.agent-runtime-service=false"];
  const without = await chart();

  expect(await chart(...issuer)).toEqual(without);
  expect(await chart(...issuer, ...off)).toEqual(without);
});

test("with a certificate issuer, a short-lived certificate names the service in its namespace", async () => {
  const certificate = (await chart(...issued)).find(
    ({ kind }) => kind === "Certificate",
  )!;

  expect(certificate.spec).toEqual({
    secretName: "agent-runtime-tls",
    duration: "24h",
    renewBefore: "8h",
    privateKey: { algorithm: "ECDSA", size: 256, rotationPolicy: "Always" },
    dnsNames: [
      `agent-runtime.${namespace}.svc`,
      `agent-runtime.${namespace}.svc.cluster.local`,
    ],
    issuerRef: { kind: "ClusterIssuer", name: "kore-local-ca" },
  });
});

test("with a certificate issuer, the service serves HTTPS from that certificate and takes a renewed one", async () => {
  const manifests = await chart(...issued);
  const container = pod(manifests).containers[0]!;

  expect(serverSettings(manifests)).toEqual({
    SERVER_SSL_BUNDLE: "serving",
    SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_CERTIFICATE: `file:${directory}/tls.crt`,
    SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_PRIVATEKEY: `file:${directory}/tls.key`,
    SPRING_SSL_BUNDLE_PEM_SERVING_RELOADONUPDATE: "true",
  });
  expect(container.volumeMounts).toContainEqual({
    name: "tls",
    mountPath: directory,
    readOnly: true,
  });
  expect(pod(manifests).volumes).toContainEqual({
    name: "tls",
    secret: { secretName: "agent-runtime-tls" },
  });
  expect(container.livenessProbe.httpGet.scheme).toBe("HTTPS");
  expect(container.readinessProbe.httpGet.scheme).toBe("HTTPS");
});

test("on nonprod the certificate comes from the platform issuer", async () => {
  const values = parse(
    await readFile(
      join(
        await findRoot(),
        "infra/environments/nonprod/values/agent-runtime.yaml",
      ),
      "utf8",
    ),
  ) as { tls?: { issuer: string } };

  expect(values.tls).toEqual({ issuer: "kore-local-ca" });
});
