import assert from "node:assert/strict";
import { test } from "vitest";
import { featureEnabled, loadRepository } from "../../src/config/index.js";
import {
  digest,
  envOf,
  madeUpValues,
  name,
  oneOf,
  render,
  volumeNamed,
} from "./credential-provider-chart-support.js";

test("with the credential-provider flag off, the chart renders no object, even with no values set", async () => {
  assert.deepEqual(await render(false, {}), []);
});

test("with the flag on, the chart renders a ServiceAccount, a Deployment and a Service, each named credential-provider", async () => {
  const documents = await render(true);
  assert.deepEqual(documents.map((document) => document.kind).sort(), [
    "Deployment",
    "Service",
    "ServiceAccount",
  ]);
  for (const document of documents) {
    assert.equal(document.metadata.name, name);
  }
});

test("the ServiceAccount is credential-provider in the namespace kore-credential-provider, the namespace the store roles bind", async () => {
  const documents = await render(true);
  const account = oneOf(documents, "ServiceAccount");
  assert.equal(account.metadata.name, "credential-provider");
  assert.equal(account.metadata.namespace, "kore-credential-provider");
  assert.equal(oneOf(documents, "Deployment").metadata.namespace, "kore-credential-provider");
  assert.equal(oneOf(documents, "Service").metadata.namespace, "kore-credential-provider");
});

test("the Service sends TCP port 8443 to the grpc port of the provider container", async () => {
  const documents = await render(true);
  const service = oneOf(documents, "Service");
  const deployment = oneOf(documents, "Deployment");
  assert.deepEqual(service.spec.ports, [
    { name: "grpc", port: 8443, targetPort: "grpc", protocol: "TCP" },
  ]);
  assert.deepEqual(deployment.spec.template.spec.containers[0]!.ports, [
    { name: "grpc", containerPort: 8443 },
  ]);
  assert.deepEqual(service.spec.selector, { "app.kubernetes.io/name": name });
  assert.equal(
    deployment.spec.template.metadata.labels["app.kubernetes.io/name"],
    name,
  );
});

test("the provider serves TLS from the pod certificate at /run/servicedns.podcert.ate.dev and checks client certificates against the pod identity trust bundle", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  const env = envOf(deployment);
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE, "/run/servicedns.podcert.ate.dev/credential-bundle.pem");
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_CLIENT_CA, "/run/podidentity.podcert.ate.dev/trust-bundle.pem");
  assert.deepEqual(volumeNamed(deployment, "servicedns").projected?.sources, [
    {
      podCertificate: {
        signerName: "servicedns.podcert.ate.dev/identity",
        keyType: "ECDSAP256",
        credentialBundlePath: "credential-bundle.pem",
      },
    },
  ]);
  assert.deepEqual(volumeNamed(deployment, "podidentity").projected?.sources, [
    {
      clusterTrustBundle: {
        signerName: "podidentity.podcert.ate.dev/identity",
        labelSelector: { matchLabels: { "podcert.ate.dev/canarying": "live" } },
        path: "trust-bundle.pem",
      },
    },
  ]);
});

test("the provider accepts the client identity of the Agent Substrate egress gateway by default, so the Deployment sets none", async () => {
  const env = envOf(oneOf(await render(true), "Deployment"));
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_CLIENT_SPIFFE_ID, undefined);
});

test("the OpenBao token is a projected token with the audience openbao, read from the path the provider reads", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  assert.equal(
    envOf(deployment).KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE,
    "/run/openbao.token/token",
  );
  assert.deepEqual(volumeNamed(deployment, "openbao-token").projected?.sources, [
    { serviceAccountToken: { audience: "openbao", expirationSeconds: 600, path: "token" } },
  ]);
});

test("the Deployment turns the provider on with the Grants and OpenBao addresses and the Agent Substrate name from the values", async () => {
  const env = envOf(oneOf(await render(true), "Deployment"));
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_ENABLED, "true");
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_PORT, "8443");
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_ATESPACE, "ate-local-proof");
  assert.equal(
    env.KORE_CREDENTIAL_PROVIDER_GRANTS_URL,
    "https://credential-grants.kore-credential-provider.svc:8080",
  );
  assert.equal(
    env.KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS,
    "https://openbao.kore-credential-provider.svc:8200",
  );
});

test("the Deployment runs as user 65532 with a read-only root, no privilege escalation and no capability, and mounts no ServiceAccount token", async () => {
  const documents = await render(true);
  const deployment = oneOf(documents, "Deployment");
  const pod = deployment.spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.deepEqual(pod.securityContext, { runAsNonRoot: true, runAsUser: 65532, runAsGroup: 65532 });
  assert.deepEqual(pod.containers[0]!.securityContext, {
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ["ALL"] },
  });
  assert.equal(oneOf(documents, "ServiceAccount").automountServiceAccountToken, false);
});

test("the Deployment takes its image from the digest in the values, so the image is pinned", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  assert.equal(
    deployment.spec.template.spec.containers[0]!.image,
    `kore/credential-provider@${digest}`,
  );
});

test("the Deployment checks OpenBao's certificate against the CA file of the values, and sends no plain http to OpenBao by default", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  const env = envOf(deployment);
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE, "/run/openbao.ca/ca.crt");
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_OPENBAO_ALLOW_HTTP, undefined);
  assert.deepEqual(volumeNamed(deployment, "openbao-ca").configMap, {
    name: "openbao-ca",
    items: [{ key: "ca.crt", path: "ca.crt" }],
  });
});

test("with no Grants CA ConfigMap named, the Deployment sets no Grants CA file and mounts no Grants CA volume", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  const container = deployment.spec.template.spec.containers[0]!;
  assert.equal(envOf(deployment).KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE, undefined);
  assert.equal(
    deployment.spec.template.spec.volumes.some((volume) => volume.name === "grants-ca"),
    false,
  );
  assert.equal(
    (container.volumeMounts ?? []).some((mount) => mount.name === "grants-ca"),
    false,
  );
});

test("with a Grants CA ConfigMap named, the Deployment mounts its key ca.crt read-only and sets the Grants CA file to it", async () => {
  const deployment = oneOf(
    await render(true, { ...madeUpValues, "credentialProvider.grantsCaConfigMap": "kore-local-ca" }),
    "Deployment",
  );
  const container = deployment.spec.template.spec.containers[0]!;
  assert.equal(envOf(deployment).KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE, "/run/grants.ca/ca.crt");
  assert.deepEqual(volumeNamed(deployment, "grants-ca").configMap, {
    name: "kore-local-ca",
    items: [{ key: "ca.crt", path: "ca.crt" }],
  });
  assert.deepEqual(
    (container.volumeMounts ?? []).find((mount) => mount.name === "grants-ca"),
    { name: "grants-ca", mountPath: "/run/grants.ca", readOnly: true },
  );
});

test("the local profile may set openbao.allowHttp, which lets the provider reach OpenBao over plain http for the proof", async () => {
  const env = envOf(
    oneOf(
      await render(true, {
        ...madeUpValues,
        "profile": "local",
        "openbao.allowHttp": "true",
        "credentialProvider.openBaoAddress": "http://openbao.kore-credential-provider.svc:8200",
      }),
      "Deployment",
    ),
  );
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_OPENBAO_ALLOW_HTTP, "true");
  assert.equal(
    env.KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS,
    "http://openbao.kore-credential-provider.svc:8200",
  );
});

for (const profile of ["nonprod", "prod"]) {
  test(`the ${profile} profile refuses openbao.allowHttp, so OpenBao is reached only over https there`, async () => {
    await assert.rejects(
      render(true, { ...madeUpValues, profile, "openbao.allowHttp": "true" }),
      (error: Error) =>
        error.message.includes("openbao.allowHttp is true") &&
        error.message.includes("only the local profile"),
    );
  });
}

test("the flag on refuses each required value that is empty, and names the value to set", async () => {
  const cases: [string, string][] = [
    ["credentialProvider.atespace", "credentialProvider.atespace"],
    ["credentialProvider.grantsUrl", "credentialProvider.grantsUrl"],
    ["credentialProvider.openBaoAddress", "credentialProvider.openBaoAddress"],
    ["credentialProvider.openBaoCaConfigMap", "credentialProvider.openBaoCaConfigMap"],
    ["image.digest", "image.digest"],
  ];
  for (const [key, named] of cases) {
    await assert.rejects(
      render(true, { ...madeUpValues, [key]: "" }),
      (error: Error) => error.message.includes(`${named} is empty`),
      `an empty ${named} must fail the render`,
    );
  }
});

test("the flag on refuses a plain http Grants address, because the token would cross the network unencrypted", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.grantsUrl": "http://credential-grants.kore-credential-provider.svc:8080",
    }),
    (error: Error) => error.message.includes("credentialProvider.grantsUrl is plain http"),
  );
});

test("the flag on refuses a plain http OpenBao address, because the token would cross the network unencrypted", async () => {
  await assert.rejects(
    render(true, {
      ...madeUpValues,
      "credentialProvider.openBaoAddress": "http://openbao.kore-credential-provider.svc:8200",
    }),
    (error: Error) => error.message.includes("credentialProvider.openBaoAddress is plain http"),
  );
});

test("the credential-provider flag is declared off in every environment the catalog lists it for", async () => {
  for (const environmentName of ["local", "vps", "managed-example", "nonprod", "prod"]) {
    const repository = await loadRepository(environmentName);
    assert.equal(
      featureEnabled(repository.environment, name),
      false,
      `${environmentName} must declare ${name}: false`,
    );
    assert.equal(
      repository.environment.features?.[name],
      false,
      `${environmentName} must list ${name} with the value false`,
    );
  }
});
