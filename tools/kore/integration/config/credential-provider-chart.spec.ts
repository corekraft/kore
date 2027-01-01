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

test("the pod template carries the app label app=credential-provider, so the Agent Substrate egress NetworkPolicy selects it on port 8443", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  assert.deepEqual(deployment.spec.template.metadata.labels, {
    app: "credential-provider",
    "app.kubernetes.io/name": "credential-provider",
    "app.kubernetes.io/part-of": "credential-provider",
  });
});

test("the provider container is ready when TCP port grpc accepts a connection, checked every 5 seconds after 2 seconds", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  assert.deepEqual(deployment.spec.template.spec.containers[0]!.readinessProbe, {
    tcpSocket: { port: "grpc" },
    initialDelaySeconds: 2,
    periodSeconds: 5,
  });
});

test("the Deployment has one replica", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  assert.equal(deployment.spec.replicas, 1);
});

test("the chart sets no Grants token file, so the worker identity route keeps its own check", async () => {
  const env = envOf(oneOf(await render(true), "Deployment"));
  assert.equal(env.KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE, undefined);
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

test("the provider reads the signer names and the trust bundle label selector from the values, so the certificate issuer is an environment choice", async () => {
  const deployment = oneOf(
    await render(true, {
      ...madeUpValues,
      "credentialProvider.serviceDnsSigner": "servicedns.podcert.example.test/issuer",
      "credentialProvider.podIdentitySigner": "podidentity.podcert.example.test/issuer",
      "credentialProvider.trustBundleLabelSelector": {
        matchLabels: { "podcert.example.test/canarying": "candidate" },
      },
      "credentialProvider.trustBundleLabelSelector.matchLabels.podcert\\.ate\\.dev/canarying": null,
    }),
    "Deployment",
  );
  assert.deepEqual(volumeNamed(deployment, "servicedns").projected?.sources, [
    {
      podCertificate: {
        signerName: "servicedns.podcert.example.test/issuer",
        keyType: "ECDSAP256",
        credentialBundlePath: "credential-bundle.pem",
      },
    },
  ]);
  assert.deepEqual(volumeNamed(deployment, "podidentity").projected?.sources, [
    {
      clusterTrustBundle: {
        signerName: "podidentity.podcert.example.test/issuer",
        labelSelector: { matchLabels: { "podcert.example.test/canarying": "candidate" } },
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
  assert.deepEqual(pod.securityContext, {
    runAsNonRoot: true,
    runAsUser: 65532,
    runAsGroup: 65532,
    seccompProfile: { type: "RuntimeDefault" },
  });
  assert.deepEqual(pod.containers[0]!.securityContext, {
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ["ALL"] },
    seccompProfile: { type: "RuntimeDefault" },
  });
  assert.equal(oneOf(documents, "ServiceAccount").automountServiceAccountToken, false);
});

test("the pod and the provider container both run under the RuntimeDefault seccomp profile, so the container runtime's default syscall filter applies", async () => {
  const deployment = oneOf(await render(true), "Deployment");
  const pod = deployment.spec.template.spec;
  assert.deepEqual(pod.securityContext.seccompProfile, { type: "RuntimeDefault" });
  assert.deepEqual(pod.containers[0]!.securityContext.seccompProfile, { type: "RuntimeDefault" });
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
