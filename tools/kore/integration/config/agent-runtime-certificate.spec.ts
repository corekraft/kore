import { expect, test } from "vitest";
import {
  enabledComponents,
  helmInstalledComponents,
  loadRepository,
} from "../../src/config/index.js";
import {
  rendered,
  withoutService,
  withService,
} from "./agent-runtime-component-support.js";

const namespace = "agent-runtime--nonprod";
const release = "kore-agent-runtime-certificate";

test("with agent-runtime-service off, the certificate component renders nothing", async () => {
  const manifests = await rendered(
    withoutService(await loadRepository("nonprod")),
    release,
  );

  expect(manifests).toEqual([]);
});

test("with agent-runtime-service on, it renders one certificate for the service in its namespace", async () => {
  const manifests = await rendered(
    withService(await loadRepository("nonprod")),
    release,
  );

  expect(manifests).toEqual([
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

test("with agent-runtime-service on and an empty issuer, it refuses and names the values to set", async () => {
  await expect(
    rendered(
      withService(await loadRepository("nonprod")),
      release,
      "--set",
      "issuer=",
    ),
  ).rejects.toThrow(
    "set issuer in the values of kore-agent-runtime-certificate",
  );
});

test("with agent-runtime-service off and an empty issuer, it neither renders nor refuses", async () => {
  await expect(
    rendered(
      withoutService(await loadRepository("nonprod")),
      release,
      "--set",
      "issuer=",
    ),
  ).resolves.toEqual([]);
});

test("the default issuer is the ClusterIssuer that the platform certificate chart renders", async () => {
  const repository = await loadRepository("nonprod");
  const issuers = (await rendered(repository, "kore-local-tls"))
    .filter(({ kind }) => kind === "ClusterIssuer")
    .map(({ metadata }) => metadata?.name);
  const issued = (await rendered(withService(repository), release)).flatMap(
    ({ spec }) => issuerNames(spec),
  );

  expect(issued).toEqual(["kore-local-ca"]);
  expect(issuers).toEqual(expect.arrayContaining(issued));
});

function issuerNames(spec: unknown): string[] {
  if (typeof spec !== "object" || spec === null || !("issuerRef" in spec)) {
    return [];
  }
  const { issuerRef } = spec;
  if (
    typeof issuerRef !== "object" ||
    issuerRef === null ||
    !("name" in issuerRef) ||
    typeof issuerRef.name !== "string"
  ) {
    return [];
  }
  return [issuerRef.name];
}

test("on an empty cluster the issuer is installed before the certificate", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const bootstrapped = enabledComponents(repository)
    .filter(
      (component) =>
        component.phase !== "configuration" &&
        component.phase !== "enforcement",
    )
    .map(({ name }) => name);
  const configured = helmInstalledComponents(repository, false)
    .filter(
      (component) =>
        component.phase === "configuration" ||
        component.phase === "enforcement",
    )
    .map(({ name }) => name);
  const installed = [...bootstrapped, ...configured];

  expect(installed).toEqual(
    expect.arrayContaining([release, "kore-local-tls"]),
  );
  expect(installed.indexOf("kore-local-tls")).toBeLessThan(
    installed.indexOf(release),
  );
});
