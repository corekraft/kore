import { expect, test } from "vitest";
import {
  enabledComponents,
  helmInstalledComponents,
  loadRepository,
} from "../../src/config/index.js";
import { rendered, withService } from "./agent-runtime-component-support.js";

const namespace = "agent-runtime--nonprod";
const release = "kore-agent-runtime-certificate";

test("with agent-runtime-service off, the certificate component renders nothing", async () => {
  const manifests = await rendered(await loadRepository("nonprod"), release);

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

test("with agent-runtime-service on and no issuer, it refuses and names the file to set", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const withoutIssuer = {
    ...repository,
    environment: {
      ...repository.environment,
      componentValues: {
        ...repository.environment.componentValues,
        [release]: [],
      },
    },
  };

  await expect(rendered(withoutIssuer, release)).rejects.toThrow(
    "infra/environments/<environment>/values/agent-runtime-certificate.yaml",
  );
});

test("with agent-runtime-service off and no issuer, it neither renders nor refuses", async () => {
  const repository = await loadRepository("nonprod");
  const withoutIssuer = {
    ...repository,
    environment: {
      ...repository.environment,
      componentValues: {
        ...repository.environment.componentValues,
        [release]: [],
      },
    },
  };

  await expect(rendered(withoutIssuer, release)).resolves.toEqual([]);
});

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
