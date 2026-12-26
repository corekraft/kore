import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const refusal =
  "ingress.internalGateway is required while golden-path-ingress-limit is on: set its name and namespace to the internal platform Gateway, or turn golden-path-ingress-limit off; kore passes it while service-listener-sets is on";

async function renderArgs(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout;
}

const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontendImage}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "ingress.issuer=kore-local-ca",
];
const internalGateway = [
  "--set",
  "ingress.internalGateway.name=kore-gateway",
  "--set",
  "ingress.internalGateway.namespace=kore-system",
];
const externalGateway = [
  "--set",
  "ingress.externalGateway.name=kore-gateway-external",
  "--set",
  "ingress.externalGateway.namespace=kore-system",
];
const flagOn = ["--set", "features.golden-path-ingress-limit=true"];
const flagOff = ["--set", "features.golden-path-ingress-limit=false"];

const documents = (rendered: string): string[] =>
  rendered.split("\n---\n").filter((doc) => /^kind: NetworkPolicy$/m.test(doc));

const onlyPolicy = (rendered: string): unknown => {
  const found = documents(rendered);
  expect(found).toHaveLength(1);
  return parse(found.join("\n---\n"));
};

const gatewayPeer = (gateway: string) => ({
  namespaceSelector: {
    matchLabels: { "kubernetes.io/metadata.name": "kore-system" },
  },
  podSelector: {
    matchLabels: { "gateway.networking.k8s.io/gateway-name": gateway },
  },
});

const policy = (gatewayPeers: object[]) => ({
  apiVersion: "networking.k8s.io/v1",
  kind: "NetworkPolicy",
  metadata: {
    name: "auth-ingress-limit",
    labels: { "app.kubernetes.io/part-of": "auth" },
  },
  spec: {
    podSelector: {},
    policyTypes: ["Ingress"],
    ingress: [
      { from: [{ podSelector: {} }] },
      { from: gatewayPeers },
      {
        from: [
          {
            namespaceSelector: {
              matchLabels: { "kubernetes.io/metadata.name": "cnpg-system" },
            },
          },
        ],
      },
    ],
  },
});

test("with golden-path-ingress-limit on the workload renders one NetworkPolicy that admits the release namespace, both shared gateways and cnpg-system", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...internalGateway,
    ...externalGateway,
    ...flagOn,
  );
  expect(onlyPolicy(rendered)).toEqual(
    policy([gatewayPeer("kore-gateway"), gatewayPeer("kore-gateway-external")]),
  );
});

test("with golden-path-ingress-limit on and no external gateway declared, the policy admits only the internal gateway", async () => {
  const rendered = await renderArgs(...workload, ...internalGateway, ...flagOn);
  expect(onlyPolicy(rendered)).toEqual(policy([gatewayPeer("kore-gateway")]));
});

test("with golden-path-ingress-limit on and no internal gateway the render is refused with the value to set", async () => {
  await expect(renderArgs(...workload, ...flagOn)).rejects.toMatchObject({
    stderr: expect.stringContaining(refusal),
  });
});

test("with golden-path-ingress-limit off the render is identical to one with the flag unset, and renders no NetworkPolicy", async () => {
  const unset = await renderArgs(...workload, ...internalGateway);
  const off = await renderArgs(...workload, ...internalGateway, ...flagOff);
  expect(off).toBe(unset);
  expect(documents(unset)).toHaveLength(0);
});
