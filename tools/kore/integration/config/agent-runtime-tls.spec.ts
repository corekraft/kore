import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import {
  enabledComponents,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";
import { component, withService } from "./agent-runtime-component-support.js";

const run = promisify(execFile);
const namespace = "agent-runtime--nonprod";
const directory = "/var/run/secrets/agent-runtime-tls";
const flag = "features.agent-runtime-service";
const issuer = ["--set", "tls.issuer=kore-local-ca"];
const issued = [...issuer, "--set", `${flag}=true`];
const withStartupProbe = ["--set", "startupProbe.periodSeconds=5"];

interface Probe {
  httpGet: { scheme?: string };
}

interface Manifest {
  kind: string;
  metadata?: { name: string; namespace?: string };
  spec?: {
    type?: string;
    template?: {
      spec: {
        containers: {
          env: { name: string; value?: string }[];
          livenessProbe: Probe;
          readinessProbe: Probe;
          startupProbe?: Probe;
          volumeMounts: { name: string; mountPath: string }[];
        }[];
        volumes: { name: string; secret?: { secretName: string } }[];
      };
    };
  };
}

function manifestsOf(stdout: string): Manifest[] {
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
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
  return manifestsOf(stdout);
}

const serviceImage = `ghcr.io/corekraft/agent-runtime/agent-sandbox@sha256:${"a".repeat(64)}`;
const serviceImageSet = [`sandbox.image=${serviceImage}`];
const serviceOn = [`${flag}=true`, ...serviceImageSet];

async function substrateChart(...set: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    join(root, "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    "--values",
    join(root, "infra/environments/nonprod/values/agent-substrate.yaml"),
    ...set.flatMap((value) => ["--set", value]),
  ]);
  return manifestsOf(stdout);
}

function pod(manifests: Manifest[]) {
  return manifests.find(({ kind }) => kind === "Deployment")!.spec!.template!
    .spec;
}

function serverSettings(manifests: Manifest[]): Record<string, string> {
  return Object.fromEntries(
    pod(manifests)
      .containers[0]!.env.filter(({ name }) => /SSL/.test(name))
      .map(({ name, value }) => [name, value!]),
  );
}

async function valuesOf(environment: string): Promise<Record<string, unknown>> {
  const text = await readFile(
    join(
      await findRoot(),
      "infra/environments",
      environment,
      "values/agent-runtime.yaml",
    ),
    "utf8",
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return "";
    }
    throw error;
  });
  return (parse(text) ?? {}) as Record<string, unknown>;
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
  const off = ["--set", `${flag}=false`];
  const without = await chart();

  expect(await chart(...issuer)).toEqual(without);
  expect(await chart(...issuer, ...off)).toEqual(without);
});

test("with the service flag on and no certificate issuer, the render refuses and names the value to set", async () => {
  await expect(chart("--set", `${flag}=true`)).rejects.toThrow(
    /tls\.issuer.*agent-runtime-service/s,
  );
});

test("the service chart renders no certificate of its own, the substrate issues it", async () => {
  expect((await chart(...issued)).map(({ kind }) => kind)).not.toContain(
    "Certificate",
  );
});

test("with the service flag off, the substrate renders no certificate of the service", async () => {
  expect(
    (await substrateChart(...serviceImageSet)).filter(
      ({ kind, metadata }) =>
        kind === "Certificate" && metadata?.name === "agent-runtime-tls",
    ),
  ).toEqual([]);
});

test("with the service flag on, the substrate issues a short-lived certificate that names the service in its namespace", async () => {
  const certificate = (await substrateChart(...serviceOn)).find(
    ({ kind, metadata }) =>
      kind === "Certificate" && metadata?.name === "agent-runtime-tls",
  )!;

  expect(certificate.metadata).toEqual({
    name: "agent-runtime-tls",
    namespace,
  });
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
});

test("with a certificate issuer, the liveness and readiness probes ask HTTPS", async () => {
  const container = pod(await chart(...issued)).containers[0]!;

  expect(container.livenessProbe.httpGet.scheme).toBe("HTTPS");
  expect(container.readinessProbe.httpGet.scheme).toBe("HTTPS");
});

test("with a certificate issuer and a startup probe, the startup probe asks HTTPS too", async () => {
  const container = pod(await chart(...issued, ...withStartupProbe))
    .containers[0]!;

  expect(container.startupProbe!.httpGet.scheme).toBe("HTTPS");
});

test("with a certificate issuer, the service opens no route, load balancer or node port and no network policy changes", async () => {
  const without = await chart(...withStartupProbe);
  const manifests = await chart(...issued, ...withStartupProbe);
  const kinds = manifests.map(({ kind }) => kind);
  const networkPolicies = (all: Manifest[]) =>
    all.filter(({ kind }) => kind === "NetworkPolicy");

  expect(kinds).not.toContain("HTTPRoute");
  expect(kinds).not.toContain("ListenerSet");
  expect(kinds).not.toContain("Ingress");
  expect(manifests.find(({ kind }) => kind === "Service")!.spec!.type).toBe(
    undefined,
  );
  expect(networkPolicies(manifests)).toEqual(networkPolicies(without));
});

test("on nonprod the certificate comes from the platform issuer, and no other values file sets one", async () => {
  const environments = (
    await readdir(join(await findRoot(), "infra/environments"), {
      withFileTypes: true,
    })
  )
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  expect((await valuesOf("nonprod")).tls).toEqual({ issuer: "kore-local-ca" });
  for (const environment of environments.filter((name) => name !== "nonprod")) {
    expect(
      (await valuesOf(environment)).tls,
      `infra/environments/${environment}/values/agent-runtime.yaml sets a certificate issuer`,
    ).toBe(undefined);
  }
});

test("the CRD of the certificate exists before the substrate, and the issuer exists before the service starts", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const order = enabledComponents(repository).map(({ name }) => name);
  const release = "kore-agent-runtime";
  const substrate = "kore-agent-substrate";

  expect(component(repository, substrate).dependencies).toContain(
    "cert-manager",
  );
  expect(component(repository, release).dependencies).toEqual(
    expect.arrayContaining(["kore-local-tls", substrate]),
  );
  expect(order.indexOf("cert-manager")).toBeLessThan(order.indexOf(substrate));
  expect(order.indexOf("kore-local-tls")).toBeLessThan(order.indexOf(release));
  expect(order.indexOf(substrate)).toBeLessThan(order.indexOf(release));
});

test("the rollout of the service waits for its certificate before its deployment", async () => {
  const repository = withService(await loadRepository("nonprod"));

  expect(component(repository, "kore-agent-runtime").readiness).toEqual([
    "certificate/agent-runtime-tls",
    "deployment/agent-runtime",
  ]);
});

test("the pod waits for the Secret of the certificate, since its volume is not optional", async () => {
  expect(pod(await chart(...issued)).volumes).toContainEqual({
    name: "tls",
    secret: { secretName: "agent-runtime-tls" },
  });
  expect(
    pod(await chart(...issued)).volumes.find(({ name }) => name === "tls"),
  ).not.toHaveProperty("secret.optional");
});

test("the certificate of the service comes from a component that kore installs, and no component owned by argocd renders into the service namespace", async () => {
  const repository = withService(await loadRepository("nonprod"));

  expect(component(repository, "kore-agent-substrate").owner).toBeUndefined();
  expect(
    enabledComponents(repository).filter(
      ({ owner, namespace: target }) =>
        owner === "argocd" && target === namespace,
    ),
  ).toEqual([]);
});
