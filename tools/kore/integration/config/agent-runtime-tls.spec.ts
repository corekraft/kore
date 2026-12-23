import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  component,
  digest,
  rendered,
  withService,
  type Manifest,
} from "./agent-runtime-component-support.js";

interface Probe {
  httpGet: { path: string; port: string; scheme?: string };
}

interface Deployment {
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
}

async function chart(...args: string[]): Promise<Manifest[]> {
  const repository = withService(await loadRepository("nonprod"));
  return rendered(
    repository,
    "kore-agent-runtime",
    "--set",
    `image.digest=${digest}`,
    ...args,
  );
}

function pod(manifests: Manifest[]) {
  const deployment = manifests.find(({ kind }) => kind === "Deployment")!
    .spec as Deployment;
  return deployment.template.spec;
}

function serverSettings(manifests: Manifest[]): Record<string, string> {
  return Object.fromEntries(
    pod(manifests)
      .containers[0]!.env.filter(({ name }) => /SSL/.test(name))
      .map(({ name, value }) => [name, value!]),
  );
}

const issued = ["--set", "tls.issuer=kore-local-ca"];

test("with no certificate issuer, the service serves plain HTTP and asks for no certificate", async () => {
  const manifests = await chart();

  expect(manifests.map(({ kind }) => kind)).not.toContain("Certificate");
  expect(serverSettings(manifests)).toEqual({});
  expect(pod(manifests).volumes.map(({ name }) => name)).not.toContain("tls");
  expect(pod(manifests).containers[0]!.readinessProbe.httpGet.scheme).toBe(
    undefined,
  );
});

test("with a certificate issuer, a short-lived certificate names the service", async () => {
  const { namespace } = component(
    await loadRepository("nonprod"),
    "kore-agent-runtime",
  );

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
  const directory = "/var/run/secrets/agent-runtime-tls";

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

test.each([false, true])(
  "the chart makes no ConfigMap for the person, with the flags %s",
  async (value) => {
    const flags = {
      "agent-runtime.sandbox-api": value,
      "agent-runtime.substrate": value,
      "agent-runtime.caller-tokens": value,
    };

    const manifests = await chart(
      "--set-json",
      `flags=${JSON.stringify(flags)}`,
    );

    expect(
      manifests
        .filter(({ kind }) => kind === "ConfigMap")
        .map(({ metadata }) => metadata.name),
    ).not.toContain("agent-runtime-person");
  },
);
