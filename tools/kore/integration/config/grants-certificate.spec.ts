import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  enabledComponents,
  featureEnabled,
  findRoot,
  helmInstalledComponents,
  loadRepository,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const RELEASE = "kore-grants-certificate";
const CHART = "infra/charts/grants-certificate";
const FLAG = "grants-service";
const NAMESPACE = "grants";

interface Manifest {
  apiVersion?: string;
  kind?: string;
  metadata?: { name?: string; namespace?: string };
  spec?: unknown;
}

function component(repository: Repository, name: string): Component {
  const found = repository.catalog.components.find((c) => c.name === name);
  if (!found) {
    throw new Error(
      `No component named ${name}. Add it to infra/catalog/components.yaml.`,
    );
  }
  return found;
}

function withGrants(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [FLAG]: on },
    },
  };
}

async function renderedComponent(
  repository: Repository,
  name: string,
  ...args: string[]
): Promise<Manifest[]> {
  const target = component(repository, name);
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        target,
        helmTemplateArgs(repository, target),
      ),
      ...args,
    ],
    { capture: true },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function rendered(repository: Repository, ...args: string[]) {
  return renderedComponent(repository, RELEASE, ...args);
}

async function environmentNames(): Promise<string[]> {
  const entries = await readdir(join(await findRoot(), "infra/environments"), {
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
}

test("with grants-service off, the chart renders no Certificate in any environment", async () => {
  for (const environment of await environmentNames()) {
    const repository = await loadRepository(environment);

    assert.equal(
      featureEnabled(repository.environment, FLAG),
      false,
      `${environment} turns ${FLAG} on`,
    );
    assert.deepEqual(
      await rendered(repository),
      [],
      `${environment} renders an object while ${FLAG} is off`,
    );
  }
});

test("with grants-service on, the chart renders one grants-tls Certificate for Service grants in the Grants namespace, issued by kore-local-ca by default", async () => {
  const certificates = await rendered(
    withGrants(await loadRepository("nonprod"), true),
  );

  assert.deepEqual(certificates, [
    {
      apiVersion: "cert-manager.io/v1",
      kind: "Certificate",
      metadata: { name: "grants-tls", namespace: NAMESPACE },
      spec: {
        secretName: "grants-tls",
        duration: "24h",
        renewBefore: "8h",
        privateKey: { algorithm: "ECDSA", size: 256, rotationPolicy: "Always" },
        dnsNames: ["grants.grants.svc", "grants.grants.svc.cluster.local"],
        issuerRef: { kind: "ClusterIssuer", name: "kore-local-ca" },
      },
    },
  ]);
});

test("with grants-service on and an empty issuer, the chart refuses and names the values to set", async () => {
  await assert.rejects(
    rendered(
      withGrants(await loadRepository("nonprod"), true),
      "--set",
      "issuer=",
    ),
    /set issuer in the values of kore-grants-certificate.*grants-service/s,
  );
});

test("with grants-service off and an empty issuer, the chart neither renders nor refuses", async () => {
  assert.deepEqual(
    await rendered(
      withGrants(await loadRepository("nonprod"), false),
      "--set",
      "issuer=",
    ),
    [],
  );
});

test("the default issuer is the ClusterIssuer that the platform certificate chart renders", async () => {
  const repository = await loadRepository("nonprod");
  const issuers = (await renderedComponent(repository, "kore-local-tls"))
    .filter(({ kind }) => kind === "ClusterIssuer")
    .map(({ metadata }) => metadata?.name);
  const issued = (await rendered(withGrants(repository, true))).flatMap(
    ({ spec }) => issuerNames(spec),
  );

  assert.deepEqual(issued, ["kore-local-ca"]);
  assert.ok(issuers.includes("kore-local-ca"));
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
  const repository = withGrants(await loadRepository("nonprod"), true);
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

  assert.ok(installed.includes("kore-local-tls"));
  assert.ok(installed.includes(RELEASE));
  assert.ok(
    installed.indexOf("kore-local-tls") < installed.indexOf(RELEASE),
  );
});

test("the catalog declares kore-grants-certificate in namespace grants after kore-local-tls, gated by grants-service, ready on certificate/grants-tls", async () => {
  const repository = await loadRepository("nonprod");
  const declared = component(repository, RELEASE);

  assert.deepEqual(declared, {
    name: "kore-grants-certificate",
    phase: "configuration",
    namespace: NAMESPACE,
    applicationNamespace: true,
    kind: "local-chart",
    chart: CHART,
    version: "local",
    featureFlag: FLAG,
    ownsCRDs: [],
    dependencies: ["kore-local-tls"],
    timeout: "5m",
    readiness: ["certificate/grants-tls"],
  });
  assert.ok(
    repository.readiness.requirements.some((requirement) =>
      requirement.components?.includes(RELEASE),
    ),
    "a readiness requirement names kore-grants-certificate",
  );
});
