import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import {
  enabledComponents,
  findRoot,
  helmInstalledComponents,
  loadRepository,
} from "../../src/config/index.js";
import {
  component,
  rendered,
  withoutService,
  withService,
} from "./agent-runtime-component-support.js";

const run = promisify(execFile);
const namespace = "agent-runtime--nonprod";
const directory = "/var/run/secrets/agent-runtime-tls";
const flag = "features.agent-runtime-service";
const issued = ["--set", "tls.issuer=kore-local-ca", "--set", `${flag}=true`];
const withStartupProbe = ["--set", "startupProbe.periodSeconds=5"];
const sandbox = [
  "--set",
  `sandbox.image=ghcr.io/corekraft/agent-runtime/agent-sandbox@sha256:${"a".repeat(64)}`,
];

interface Probe {
  httpGet: { scheme?: string };
}

interface Object {
  kind: string;
  metadata?: { name: string; namespace?: string };
  spec?: {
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

async function chart(...args: string[]): Promise<Object[]> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    "--namespace",
    namespace,
    ...args,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Object | null)
    .filter((object): object is Object => object !== null);
}

function pod(objects: Object[]) {
  return objects.find(({ kind }) => kind === "Deployment")!.spec!.template!
    .spec;
}

function serverSettings(objects: Object[]): Record<string, string> {
  return Object.fromEntries(
    pod(objects)
      .containers[0]!.env.filter(({ name }) => /SSL/.test(name))
      .map(({ name, value }) => [name, value!]),
  );
}

async function valuesOf(
  environment: string,
  file: string,
): Promise<Record<string, unknown>> {
  const text = await readFile(
    join(await findRoot(), "infra/environments", environment, "values", file),
    "utf8",
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return "";
    }
    throw error;
  });
  return (parse(text) ?? {}) as Record<string, unknown>;
}

test("without a certificate issuer, the service serves plain HTTP and renders no certificate", async () => {
  const objects = await chart();

  expect(objects.map(({ kind }) => kind)).not.toContain("Certificate");
  expect(serverSettings(objects)).toEqual({});
  expect(pod(objects).volumes.map(({ name }) => name)).not.toContain("tls");
});

test("with the service flag off, a certificate issuer changes nothing", async () => {
  const without = await chart();

  expect(await chart("--set", "tls.issuer=kore-local-ca")).toEqual(without);
  expect(
    await chart("--set", "tls.issuer=kore-local-ca", "--set", `${flag}=false`),
  ).toEqual(without);
});

test("with the service flag on and no tls.issuer, the render refuses and names the value to set", async () => {
  await expect(chart("--set", `${flag}=true`)).rejects.toThrow(
    /tls\.issuer.*agent-runtime-service/s,
  );
});

test("with a certificate issuer, the service serves HTTPS from its Secret, asks HTTPS on each probe, and does not start before the Secret exists", async () => {
  const objects = await chart(...issued, ...withStartupProbe);
  const container = pod(objects).containers[0]!;

  expect(serverSettings(objects)).toEqual({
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
  expect(pod(objects).volumes).toContainEqual({
    name: "tls",
    secret: { secretName: "agent-runtime-tls" },
  });
  expect(container.livenessProbe.httpGet.scheme).toBe("HTTPS");
  expect(container.readinessProbe.httpGet.scheme).toBe("HTTPS");
  expect(container.startupProbe!.httpGet.scheme).toBe("HTTPS");
});

test("with a certificate issuer, the service opens no route, load balancer or node port, and its network policy is unchanged", async () => {
  const without = await chart(...withStartupProbe);
  const objects = await chart(...issued, ...withStartupProbe);
  const networkPolicies = (all: Object[]) =>
    all.filter(({ kind }) => kind === "NetworkPolicy");

  for (const kind of ["HTTPRoute", "ListenerSet", "Ingress"]) {
    expect(objects.map((object) => object.kind)).not.toContain(kind);
  }
  expect(networkPolicies(objects)).toEqual(networkPolicies(without));
});

test("the certificate component renders the certificate of the service only while the flag is on", async () => {
  const off = withoutService(await loadRepository("nonprod"));
  const certificates = async (repository: typeof off) =>
    (await rendered(repository, "kore-agent-runtime-certificate")).filter(
      ({ kind }) => kind === "Certificate",
    ) as Object[];

  expect(await certificates(off)).toEqual([]);
  expect(await certificates(withService(off))).toEqual([
    {
      apiVersion: "cert-manager.io/v1",
      kind: "Certificate",
      metadata: { name: "agent-runtime-tls", namespace },
      spec: {
        secretName: "agent-runtime-tls",
        duration: "24h",
        renewBefore: "8h",
        privateKey: { algorithm: "ECDSA", size: 256, rotationPolicy: "Always" },
        dnsNames: [
          `agent-runtime.${namespace}.svc`,
          `agent-runtime.${namespace}.svc.cluster.local`,
        ],
        issuerRef: { kind: "ClusterIssuer", name: "kore-local-ca" },
      },
    },
  ]);
});

test("the certificate that the component renders is issued by the tls.issuer of the service; kore-local sets exactly kore-local-ca on purpose, and no environment other than nonprod and kore-local sets one", async () => {
  const environments = (
    await readdir(join(await findRoot(), "infra/environments"), {
      withFileTypes: true,
    })
  )
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const service = await valuesOf("nonprod", "agent-runtime.yaml");
  const certificates = (
    await rendered(
      withService(await loadRepository("nonprod")),
      "kore-agent-runtime-certificate",
    )
  ).filter(({ kind }) => kind === "Certificate");

  expect(certificates).toEqual([
    expect.objectContaining({
      spec: expect.objectContaining({
        issuerRef: {
          kind: "ClusterIssuer",
          name: (service.tls as { issuer: string }).issuer,
        },
      }),
    }),
  ]);
  expect((await valuesOf("local", "agent-runtime.yaml")).tls).toEqual({
    issuer: "kore-local-ca",
  });
  for (const environment of environments.filter(
    (name) => name !== "nonprod" && name !== "local",
  )) {
    expect(
      (await valuesOf(environment, "agent-runtime.yaml")).tls,
      `infra/environments/${environment}/values/agent-runtime.yaml sets a certificate issuer`,
    ).toBe(undefined);
  }
});

test("the certificate component refuses an empty issuer, and names the values to set", async () => {
  await expect(
    rendered(
      withService(await loadRepository("nonprod")),
      "kore-agent-runtime-certificate",
      "--set",
      "issuer=",
    ),
  ).rejects.toThrow(
    "set issuer in the values of kore-agent-runtime-certificate",
  );
});

test("on an empty cluster the issuer is installed before the certificate, and the certificate before the service", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const bootstrapped = enabledComponents(repository)
    .filter(
      (candidate) =>
        candidate.phase !== "configuration" &&
        candidate.phase !== "enforcement",
    )
    .map(({ name }) => name);
  const configured = helmInstalledComponents(repository, false)
    .filter(
      (candidate) =>
        candidate.phase === "configuration" ||
        candidate.phase === "enforcement",
    )
    .map(({ name }) => name);
  const installed = [...bootstrapped, ...configured];
  const certificate = "kore-agent-runtime-certificate";
  const release = "kore-agent-runtime";

  expect(component(repository, release).dependencies).toEqual(
    expect.arrayContaining([certificate, "kore-local-tls"]),
  );
  expect(installed.indexOf("cert-manager")).toBeLessThan(
    installed.indexOf("kore-local-tls"),
  );
  expect(installed.indexOf("kore-local-tls")).toBeLessThan(
    installed.indexOf(certificate),
  );
  expect(installed.indexOf(certificate)).toBeLessThan(
    installed.indexOf(release),
  );
  expect(
    (await rendered(repository, "kore-agent-substrate", ...sandbox)).filter(
      ({ kind, metadata }) =>
        kind === "Certificate" && metadata?.name === "agent-runtime-tls",
    ),
    "the bootstrap stage installs the certificate before its issuer",
  ).toEqual([]);
});

test("the rollout of the service waits for its certificate before its deployment", async () => {
  const repository = withService(await loadRepository("nonprod"));

  expect(component(repository, "kore-agent-runtime").readiness).toEqual([
    "certificate/agent-runtime-tls",
    "deployment/agent-runtime",
  ]);
});

test("with the service flag on, no chart owned by argocd renders an object into the service namespace, and the component renders the certificate", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const argocd = enabledComponents(repository).filter(
    ({ owner, kind }) => owner === "argocd" && kind === "local-chart",
  );

  for (const { name, namespace: releaseNamespace } of argocd) {
    const objects = (await rendered(repository, name)) as Object[];
    expect(
      objects
        .filter(
          ({ metadata }) =>
            (metadata?.namespace ?? releaseNamespace) === namespace,
        )
        .map(({ kind, metadata }) => `${kind}/${metadata?.name}`),
      `${name} renders into ${namespace}`,
    ).toEqual([]);
  }
  expect(
    ((await rendered(repository, "kore-agent-runtime-certificate")) as Object[])
      .filter(
        ({ kind, metadata }) =>
          kind === "Certificate" && metadata?.namespace === namespace,
      )
      .map(({ metadata }) => metadata?.name),
  ).toEqual(["agent-runtime-tls"]);
});
