import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

function certificateRender(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-local-tls",
  );
  assert.ok(component, "kore-local-tls is in the catalog");
  return execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, encoding: "utf8" },
  );
}

async function withCa(name: string, on: boolean): Promise<Repository> {
  const repository = await loadRepository(name);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "in-cluster-ca": on },
    },
  };
}

function documents(
  rendered: string,
): { kind: string; name: string; text: string }[] {
  return rendered
    .split(/^---$/m)
    .map((text) => text.trim())
    .filter((text) => /^kind:/m.test(text))
    .map((text) => ({
      kind: /^kind: (\S+)$/m.exec(text)![1]!,
      name: /^ {2}name: (\S+)$/m.exec(text)![1]!,
      text,
    }));
}

test("with in-cluster-ca on, the vps certificate release creates the cluster's own self-signed root CA: a SelfSigned issuer, a CA Certificate, and the CA ClusterIssuer the gateway certificate names", async () => {
  const docs = documents(certificateRender(await withCa("vps", true)));
  assert.deepEqual(docs.map(({ kind, name }) => `${kind}/${name}`).sort(), [
    "Certificate/kore-local",
    "Certificate/kore-local-ca",
    "Certificate/suborg-internal-wildcard-platform",
    "Certificate/suborg-wildcard-platform",
    "ClusterIssuer/kore-local-ca",
    "ClusterIssuer/kore-local-selfsigned",
    "ClusterIssuer/letsencrypt-production",
    "ClusterIssuer/letsencrypt-staging",
  ]);
  const byName = (kind: string, name: string) =>
    docs.find((d) => d.kind === kind && d.name === name)!;
  const selfSigned = byName("ClusterIssuer", "kore-local-selfsigned");
  const ca = byName("Certificate", "kore-local-ca");
  const issuer = byName("ClusterIssuer", "kore-local-ca");
  const gateway = byName("Certificate", "kore-local");
  assert.match(selfSigned.text, /^spec:\n {2}selfSigned: \{\}$/m);
  assert.match(ca.text, /^ {2}namespace: cert-manager$/m);
  assert.match(ca.text, /^ {2}isCA: true$/m);
  assert.match(ca.text, /^ {2}secretName: kore-local-ca-key-pair$/m);
  assert.match(ca.text, /^ {2}duration: 87600h$/m);
  assert.match(ca.text, /rotationPolicy: Never/);
  assert.match(
    ca.text,
    /issuerRef:\n {4}kind: ClusterIssuer\n {4}name: kore-local-selfsigned/,
  );
  assert.match(
    issuer.text,
    /^spec:\n {2}ca:\n {4}secretName: kore-local-ca-key-pair$/m,
  );
  assert.match(gateway.text, /secretName: kore-local-tls/);
  assert.match(gateway.text, /name: kore-local-ca$/m);
});

test("the vps CA render never carries a Secret, so the CA's private key is created in the cluster and never written into the repository", async () => {
  const rendered = certificateRender(await withCa("vps", true));
  assert.deepEqual(
    documents(rendered).filter(({ kind }) => kind === "Secret"),
    [],
  );
  assert.doesNotMatch(rendered, /BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)/);
});

async function withoutSuborgListeners(
  name: string,
  inClusterCa?: boolean,
): Promise<Repository> {
  const repository =
    inClusterCa === undefined
      ? await loadRepository(name)
      : await withCa(name, inClusterCa);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "suborg-gateway-listeners": false,
      },
    },
  };
}

test("with in-cluster-ca off the certificate release creates no in-cluster CA: vps renders its Let's Encrypt issuers and wildcards with acme-dns01 on, and local, whose CA kore trust install owns from the mkcert root, renders the gateway certificate alone", async () => {
  const expected: Record<string, string[]> = {
    vps: [
      "Certificate/kore-local",
      "Certificate/suborg-internal-wildcard-platform",
      "Certificate/suborg-wildcard-platform",
      "ClusterIssuer/letsencrypt-production",
      "ClusterIssuer/letsencrypt-staging",
    ],
    local: ["Certificate/kore-local"],
  };
  for (const environment of ["vps", "local"]) {
    const docs = documents(
      certificateRender(
        await withoutSuborgListeners(
          environment,
          environment === "vps" ? false : undefined,
        ),
      ),
    );
    assert.deepEqual(
      docs.map(({ kind, name }) => `${kind}/${name}`).sort(),
      expected[environment],
      environment,
    );
  }
});

test("in-cluster-ca is on in vps after its live run on kore-vps, off in managed-example, and absent from local, which the manifest does not apply it to", async () => {
  const vps = await loadRepository("vps");
  assert.equal(vps.environment.features?.["in-cluster-ca"], true);
  const managed = await loadRepository("managed-example");
  assert.equal(managed.environment.features?.["in-cluster-ca"], false);
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.["in-cluster-ca"], undefined);
});
