import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

interface Fixture {
  gateway: "internal" | "external";
  internal: string;
  public: string[];
}

const run = promisify(execFile);
const chart = "infra/charts/golden-path-workload";
const goldens = "tools/kore/integration/config/fixtures";
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

const images = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const goldenIngress = [
  "--set",
  "ingress.host=auth.acme.kore.internal",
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
const workload = [
  ...images,
  "--set",
  "ingress.host=auth.acme.example.com",
  "--set",
  "ingress.gatewayClassName=agentgateway",
];

const flagOn = [
  "--set-json",
  'features={"service-listener-sets":true}',
  "--namespace",
  "acme",
];
const flagOff = ["--set-json", 'features={"service-listener-sets":false}'];
const gateways = [
  "--set",
  "ingress.internalGateway.name=kore-gateway",
  "--set",
  "ingress.internalGateway.namespace=kore-system",
  "--set",
  "ingress.externalGateway.name=kore-gateway-external",
  "--set",
  "ingress.externalGateway.namespace=kore-system",
  "--set",
  "ingress.internalListenerSet.namespace=acme",
];

const internalRecord: Fixture = {
  gateway: "internal",
  internal: "auth.acme.example.com",
  public: [],
};
const externalDefault: Fixture = {
  gateway: "external",
  internal: "auth.acme.internal.example.com",
  public: ["auth.acme.example.com"],
};
const externalList: Fixture = {
  gateway: "external",
  internal: "auth.acme.internal.example.com",
  public: ["login.example.com", "shop.example.com"],
};

function namesArgs(input: Fixture): string[] {
  return [
    "--set",
    `ingress.gateway=${input.gateway}`,
    "--set-json",
    `ingress.names=${JSON.stringify({
      internal: input.internal,
      public: input.public,
    })}`,
  ];
}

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

async function golden(name: string): Promise<string> {
  return readFile(join(await findRoot(), goldens, name), "utf8");
}

const withoutSourceHeaders = (stdout: string) =>
  stdout.replace(/^# Source: .*\n/gm, "").trimEnd();

const documents = (stdout: string) =>
  stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

const ofKind = (stdout: string, kind: string) =>
  documents(stdout).filter((doc) =>
    new RegExp(`^kind: ${kind}$`, "m").test(doc),
  );

test("with the flag off the default render is byte-identical to main's golden", async () => {
  const rendered = await render(...images, ...flagOff);
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-default.golden.yaml"),
    ),
  );
});

test("with the flag off the own-gateway render is byte-identical to main's golden", async () => {
  const rendered = await render(
    ...images,
    ...goldenIngress,
    ...ownGateway,
    ...flagOff,
  );
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-ingress.golden.yaml"),
    ),
  );
});

test("with the flag off the shared-gateway render is byte-identical to main's golden", async () => {
  const rendered = await render(
    ...images,
    ...goldenIngress,
    ...sharedGateway,
    ...flagOff,
  );
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-shared-gateway.golden.yaml"),
    ),
  );
});

test("with the flag on an internal service renders one route on its internal name, and no Gateway, Certificate or ListenerSet", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(internalRecord),
    ...flagOn,
  );
  const routes = ofKind(rendered, "HTTPRoute");
  expect(routes).toHaveLength(1);
  expect(routes[0]).toContain(`    - "auth.acme.example.com"\n`);
  expect(ofKind(rendered, "Gateway")).toHaveLength(0);
  expect(ofKind(rendered, "Certificate")).toHaveLength(0);
  expect(ofKind(rendered, "ListenerSet")).toHaveLength(0);
});

test("with the flag on an external service with no list renders its default public name beside its internal name, with one ListenerSet for that public name", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).toContain(`    - "auth.acme.internal.example.com"\n`);
  expect(route).toContain(`    - "auth.acme.example.com"\n`);
  const listenerSets = ofKind(rendered, "ListenerSet");
  expect(listenerSets).toHaveLength(1);
  expect(listenerSets[0]).toContain(`hostname: "auth.acme.example.com"`);
});

test("with the flag on an external service with a list renders exactly the listed names beside its internal name, and one ListenerSet per listed public name", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalList),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).toContain(`    - "auth.acme.internal.example.com"\n`);
  expect(route).toContain(`    - "login.example.com"\n`);
  expect(route).toContain(`    - "shop.example.com"\n`);
  expect(route).not.toContain("auth.acme.example.com");
  const listenerSets = ofKind(rendered, "ListenerSet");
  expect(listenerSets).toHaveLength(2);
  const claimed = listenerSets.join("\n");
  expect(claimed).toContain(`hostname: "login.example.com"`);
  expect(claimed).toContain(`hostname: "shop.example.com"`);
  expect(claimed).toContain("name: kore-gateway-external\n");
});

test("with the flag on an internal service with a listed public name renders no public name and no ListenerSet, since only an external service is exposed", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs({ ...internalRecord, public: ["login.example.com"] }),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).not.toContain("login.example.com");
  expect(ofKind(rendered, "ListenerSet")).toHaveLength(0);
});

test("with the flag on each external route's parents include the ListenerSet of each public name, on its https listener, beside the Gateways", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalList),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  const parents = route!.slice(0, route!.indexOf("  hostnames:"));
  expect(parents).toContain("kind: ListenerSet\n");
  expect(parents).toContain("name: auth-external-0c6ca083\n");
  expect(parents).toContain("name: auth-external-951623a2\n");
  expect(parents).toContain("kind: ListenerSet\n");
  expect(parents).toContain("name: internal\n");
  expect(parents.match(/sectionName: https\n/g)).toHaveLength(3);
  expect(parents).not.toContain("sectionName: http\n");
});

test("with the flag on an external route's ListenerSet parent names the secret the external certificate issues", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    "--set-json",
    'externalCertificates={"issuer":"kore-local-ca","names":["auth.acme.example.com"],"http01":{"labelKey":"acme.kore.dev/http01","labelValue":"true"}}',
    ...flagOn,
  );
  const [certificate] = ofKind(rendered, "Certificate");
  const [listenerSet] = ofKind(rendered, "ListenerSet");
  const secret = /secretName: (\S+)/.exec(certificate!)![1];
  expect(listenerSet).toContain(`name: ${secret}}`);
});

test("with the flag on every route names its HTTPS listener as its section and attaches to no port 80 listener", async () => {
  for (const input of [internalRecord, externalDefault, externalList]) {
    const rendered = await render(
      ...workload,
      ...gateways,
      ...namesArgs(input),
      ...flagOn,
    );
    const [route] = ofKind(rendered, "HTTPRoute");
    expect(route).toContain("sectionName: https\n");
    expect(route).not.toContain("sectionName: http\n");
  }
});

test("with the flag on a route parents on the internal Gateway and never directly on the external Gateway, even for an external service", async () => {
  const internal = await render(
    ...workload,
    ...gateways,
    ...namesArgs(internalRecord),
    ...flagOn,
  );
  const external = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    ...flagOn,
  );
  const [internalRoute] = ofKind(internal, "HTTPRoute");
  const [externalRoute] = ofKind(external, "HTTPRoute");
  expect(internalRoute).toContain("name: kore-gateway\n");
  expect(internalRoute).not.toContain("name: kore-gateway-external\n");
  expect(externalRoute).toContain("name: kore-gateway\n");
  expect(externalRoute).not.toContain("name: kore-gateway-external\n");
});

test("with the flag on a ListenerSet, its external Certificate and its route's ListenerSet parent sit in the suborg namespace, not the release namespace", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    "--set-json",
    'externalCertificates={"issuer":"kore-local-ca","names":["auth.acme.example.com"],"http01":{"labelKey":"acme.kore.dev/http01","labelValue":"true"}}',
    ...flagOn,
  );
  const [listenerSet] = ofKind(rendered, "ListenerSet");
  const [certificate] = ofKind(rendered, "Certificate");
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(listenerSet).toContain(
    "metadata:\n  name: auth-external-8468656c\n  namespace: acme\n",
  );
  expect(certificate).toMatch(/metadata:\n  name: \S+\n  namespace: acme\n/);
  expect(route).toContain(
    "      name: auth-external-8468656c\n      namespace: acme\n",
  );
});

test("with the flag on a service whose release namespace is not its suborg namespace is refused, naming both", async () => {
  await expect(
    render(
      ...workload,
      ...gateways,
      ...namesArgs(externalDefault),
      ...flagOn,
      "--namespace",
      "auth--prod",
    ),
  ).rejects.toThrow(
    /release namespace auth--prod is not its suborg namespace acme/,
  );
});
