import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const host = "auth.acme.kore.internal";
const chart = "infra/charts/golden-path-workload";
const golden = "tools/kore/integration/config/fixtures";

const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  `ingress.host=${host}`,
  "--set",
  "ingress.gatewayClassName=agentgateway",
];
const ownGateway = ["--set", "ingress.issuer=kore-local-ca"];
const sharedGateway = [
  "--set",
  "ingress.sharedGateway.name=kore-shared",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];

async function render(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, chart),
    ...set,
  ]);
  return stdout;
}

async function fixture(name: string): Promise<string> {
  return readFile(join(await findRoot(), golden, name), "utf8");
}

async function template(name: string): Promise<string> {
  return readFile(join(await findRoot(), chart, "templates", name), "utf8");
}

const objects = (stdout: string) =>
  stdout
    .split("\n---\n")
    .filter((doc) => /^kind:/m.test(doc))
    .map((doc) => doc.replace(/^# Source: .*\n/gm, "").trimEnd());

test("the default-host Certificate renders from its own template and ingress.yaml renders none", async () => {
  const certificate = await template("certificate.yaml");
  const ingress = await template("ingress.yaml");
  expect(certificate).toContain("kind: Certificate");
  expect(certificate).toContain("issuerRef:");
  expect(certificate).toContain("dnsNames:");
  expect(ingress).not.toContain("kind: Certificate");
  expect(ingress).toContain("kind: Gateway");
  expect(ingress).toContain("kind: HTTPRoute");
});

test("the own-gateway render keeps the same objects as main, Source headers aside", async () => {
  const rendered = await render(...workload, ...ownGateway);
  assert.deepEqual(
    objects(rendered),
    objects(await fixture("golden-path-workload-ingress.golden.yaml")),
  );
});

test("the shared-gateway render stays byte-identical to main, with no Certificate", async () => {
  const rendered = await render(...workload, ...sharedGateway);
  assert.equal(
    rendered.trimEnd(),
    (
      await fixture("golden-path-workload-shared-gateway.golden.yaml")
    ).trimEnd(),
  );
  expect(rendered).not.toContain("kind: Certificate");
});
