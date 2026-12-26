import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const sharedGatewayRefusal =
  "ingress.sharedGateway is required while golden-path-ingress-limit is on and service-listener-sets is off: set its name and namespace to the shared platform Gateway, or turn golden-path-ingress-limit off; kore passes it while platform-shared-gateway is on";
const internalGatewayRefusal =
  "ingress.internalGateway is required while service-listener-sets is on: set its name and namespace to the internal platform Gateway";
const databaseOperatorNamespaceRefusal =
  "ingress.databaseOperator.namespace is required while golden-path-ingress-limit is on: set it to the namespace of the database operator, or turn golden-path-ingress-limit off; kore passes it while golden-path-ingress-limit is on";
const databasePodLabelRefusal =
  "ingress.databaseOperator.podLabel is required while golden-path-ingress-limit is on: set it to the label that names the cluster of each database pod, or turn golden-path-ingress-limit off; kore passes it while golden-path-ingress-limit is on";
const probeAddress = "169.254.7.127/32";
const gatewayNameLabel = "gateway.networking.k8s.io/gateway-name";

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
const sharedGateway = [
  "--set",
  "ingress.sharedGateway.name=kore-gateway",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];
const sharedExternalParent = [
  "--set",
  "ingress.sharedGateway.externalParent.name=kore-gateway-external",
  "--set",
  "ingress.sharedGateway.externalParent.namespace=kore-system",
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
const listenerSets = [
  "--set",
  "features.service-listener-sets=true",
  "--set-json",
  'ingress.names={"internal":"auth.acme.kore.internal","public":[]}',
  "--set",
  "ingress.internalListenerSet.namespace=default",
];
const databaseOperator = (namespace: string, podLabel: string) => [
  "--set",
  `ingress.databaseOperator.namespace=${namespace}`,
  "--set",
  `ingress.databaseOperator.podLabel=${podLabel}`,
];
const meshProbe = (cidr: string) => ["--set", `ingress.meshProbeCIDR=${cidr}`];
const flagOn = [
  "--set",
  "features.golden-path-ingress-limit=true",
  ...databaseOperator("cnpg-system", "cnpg.io/cluster"),
  ...meshProbe(probeAddress),
];
const flagOff = ["--set", "features.golden-path-ingress-limit=false"];

const documents = (rendered: string): string[] =>
  rendered.split("\n---\n").filter((doc) => /^kind: NetworkPolicy$/m.test(doc));

const policies = (rendered: string): unknown[] =>
  documents(rendered).map((doc) => parse(doc));

type Labels = Record<string, string>;
type Selector = {
  matchLabels?: Labels;
  matchExpressions?: { key: string; operator: string }[];
};
type Peer = {
  namespaceSelector?: { matchLabels?: Labels };
  podSelector?: Selector;
  ipBlock?: { cidr: string };
};
type NetworkPolicy = {
  metadata: { name: string };
  spec: { podSelector: Selector; ingress?: { from?: Peer[] }[] };
};

const networkPolicies = (rendered: string): NetworkPolicy[] =>
  documents(rendered).map((doc) => parse(doc) as NetworkPolicy);

function selects(selector: Selector, labels: Labels): boolean {
  const labelsMatch = Object.entries(selector.matchLabels ?? {}).every(
    ([key, value]) => labels[key] === value,
  );
  const expressionsMatch = (selector.matchExpressions ?? []).every(
    ({ key, operator }) => {
      if (operator === "Exists") {
        return key in labels;
      }
      if (operator === "DoesNotExist") {
        return !(key in labels);
      }
      throw new Error(
        `This spec reads the Exists and DoesNotExist operators only, not ${operator}. Extend selects in this spec to read it.`,
      );
    },
  );
  return labelsMatch && expressionsMatch;
}

function admitsNamespace(policy: NetworkPolicy, namespace: string): boolean {
  return (policy.spec.ingress ?? []).some((rule) =>
    (rule.from ?? []).some(
      (peer) =>
        peer.namespaceSelector !== undefined &&
        (Object.keys(peer.namespaceSelector).length === 0 ||
          peer.namespaceSelector.matchLabels?.[
            "kubernetes.io/metadata.name"
          ] === namespace),
    ),
  );
}

const frontendPod: Labels = {
  "app.kubernetes.io/name": "auth-frontend",
  "app.kubernetes.io/part-of": "auth",
};
const bffPod: Labels = {
  "app.kubernetes.io/name": "auth-bff",
  "app.kubernetes.io/part-of": "auth",
};

const gatewayPeer = (gateway: string) => ({
  namespaceSelector: {
    matchLabels: { "kubernetes.io/metadata.name": "kore-system" },
  },
  podSelector: {
    matchLabels: { [gatewayNameLabel]: gateway },
  },
});

const probeRule = (cidr: string) => ({ from: [{ ipBlock: { cidr } }] });

const policy = (
  gatewayPeers: object[],
  operatorNamespace: string,
  probeRules: object[] = [probeRule(probeAddress)],
) => ({
  apiVersion: "networking.k8s.io/v1",
  kind: "NetworkPolicy",
  metadata: {
    name: "auth-ingress-limit",
    labels: { "app.kubernetes.io/part-of": "auth" },
  },
  spec: {
    podSelector: {
      matchExpressions: [{ key: gatewayNameLabel, operator: "DoesNotExist" }],
    },
    policyTypes: ["Ingress"],
    ingress: [
      { from: [{ podSelector: {} }] },
      { from: gatewayPeers },
      {
        from: [
          {
            namespaceSelector: {
              matchLabels: {
                "kubernetes.io/metadata.name": operatorNamespace,
              },
            },
          },
        ],
      },
      ...probeRules,
    ],
  },
});

const databasePolicy = (podLabel: string) => ({
  apiVersion: "networking.k8s.io/v1",
  kind: "NetworkPolicy",
  metadata: {
    name: "auth-database-ingress-limit",
    labels: { "app.kubernetes.io/part-of": "auth" },
  },
  spec: {
    podSelector: {
      matchExpressions: [{ key: podLabel, operator: "Exists" }],
    },
    policyTypes: ["Ingress"],
    ingress: [
      {
        from: [
          {
            namespaceSelector: {
              matchLabels: { "kubernetes.io/metadata.name": "kore-backup" },
            },
          },
        ],
        ports: [{ protocol: "TCP", port: 5432 }],
      },
    ],
  },
});

test("with golden-path-ingress-limit on and service-listener-sets off, the release namespace policy admits the shared gateway and its external parent, each as its exact object", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    ...sharedExternalParent,
    ...flagOn,
  );
  expect(policies(rendered)).toEqual([
    policy(
      [gatewayPeer("kore-gateway"), gatewayPeer("kore-gateway-external")],
      "cnpg-system",
    ),
    databasePolicy("cnpg.io/cluster"),
  ]);
});

test("with golden-path-ingress-limit on and service-listener-sets off and no external parent, the release namespace policy admits only the shared gateway", async () => {
  const rendered = await renderArgs(...workload, ...sharedGateway, ...flagOn);
  expect(policies(rendered)).toEqual([
    policy([gatewayPeer("kore-gateway")], "cnpg-system"),
    databasePolicy("cnpg.io/cluster"),
  ]);
});

test("with golden-path-ingress-limit on and service-listener-sets on, the release namespace policy admits the internal and external gateways and not the shared gateway", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...listenerSets,
    ...internalGateway,
    ...externalGateway,
    ...sharedGateway,
    ...flagOn,
  );
  expect(policies(rendered)).toEqual([
    policy(
      [gatewayPeer("kore-gateway"), gatewayPeer("kore-gateway-external")],
      "cnpg-system",
    ),
    databasePolicy("cnpg.io/cluster"),
  ]);
});

test("with golden-path-ingress-limit on, the release namespace policy admits the database operator namespace that the values name, and the database policy selects the pod label that they name", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    ...flagOn,
    ...databaseOperator("db-operator-system", "acme.io/database-cluster"),
  );
  expect(policies(rendered)).toEqual([
    policy([gatewayPeer("kore-gateway")], "db-operator-system"),
    databasePolicy("acme.io/database-cluster"),
  ]);
});

test("the flag golden-path-ingress-limit requires platform-shared-gateway and does not require service-listener-sets", async () => {
  const root = await findRoot();
  const catalog = parse(
    await readFile(join(root, "infra/catalog/flags.yaml"), "utf8"),
  ) as { flags: { name: string; requires?: string[] }[] };
  const entry = catalog.flags.find(
    (flag) => flag.name === "golden-path-ingress-limit",
  );
  expect(entry?.requires).toEqual(["platform-shared-gateway"]);
  expect(entry?.requires).not.toContain("service-listener-sets");
});

test("the release namespace policy leaves out the pods of an app's own Gateway", async () => {
  const rendered = await renderArgs(...workload, ...sharedGateway, ...flagOn);
  expect(networkPolicies(rendered)[0]?.spec.podSelector).toEqual({
    matchExpressions: [{ key: gatewayNameLabel, operator: "DoesNotExist" }],
  });
});

test("the release namespace policy admits the mesh probe address 169.254.7.127/32 for every pod", async () => {
  const rendered = await renderArgs(...workload, ...sharedGateway, ...flagOn);
  expect(policies(rendered)[0]).toMatchObject({
    spec: {
      ingress: expect.arrayContaining([
        { from: [{ ipBlock: { cidr: probeAddress } }] },
      ]),
    },
  });
});

test("the release namespace policy admits the mesh probe address that ingress.meshProbeCIDR names, and no other probe address", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    ...flagOn,
    ...meshProbe("10.0.0.5/32"),
  );
  expect(policies(rendered)[0]).toEqual(
    policy([gatewayPeer("kore-gateway")], "cnpg-system", [
      probeRule("10.0.0.5/32"),
    ]),
  );
});

test("with golden-path-ingress-limit on and no mesh probe address, the release namespace policy admits no probe address, so it admits less", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    "--set",
    "features.golden-path-ingress-limit=true",
    ...databaseOperator("cnpg-system", "cnpg.io/cluster"),
  );
  expect(policies(rendered)[0]).toEqual(
    policy([gatewayPeer("kore-gateway")], "cnpg-system", []),
  );
});

test("with golden-path-ingress-limit on and an empty mesh probe address, the release namespace policy admits no probe address", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    ...flagOn,
    ...meshProbe(""),
  );
  expect(policies(rendered)[0]).toEqual(
    policy([gatewayPeer("kore-gateway")], "cnpg-system", []),
  );
});

test("the database policy selects only the cnpg.io/cluster pods and admits the kore-backup namespace on TCP 5432 alone", async () => {
  const rendered = await renderArgs(...workload, ...sharedGateway, ...flagOn);
  expect(policies(rendered)[1]).toEqual(databasePolicy("cnpg.io/cluster"));
});

test("no NetworkPolicy that selects a frontend or BFF pod admits the kore-backup namespace", async () => {
  const rendered = await renderArgs(
    ...workload,
    ...sharedGateway,
    ...sharedExternalParent,
    ...flagOn,
  );
  const rules = networkPolicies(rendered);
  expect(rules).toHaveLength(2);
  const offending = rules
    .filter((rule) =>
      [frontendPod, bffPod].some((labels) =>
        selects(rule.spec.podSelector, labels),
      ),
    )
    .filter((rule) => admitsNamespace(rule, "kore-backup"))
    .map((rule) => rule.metadata.name);
  expect(offending).toEqual([]);
});

test("with golden-path-ingress-limit on and service-listener-sets off, the render is refused when no shared gateway is set, naming the value to set", async () => {
  await expect(renderArgs(...workload, ...flagOn)).rejects.toMatchObject({
    stderr: expect.stringContaining(sharedGatewayRefusal),
  });
});

test("with golden-path-ingress-limit on and service-listener-sets on, the render is refused when no internal gateway is set, naming the value to set", async () => {
  await expect(
    renderArgs(...workload, ...listenerSets, ...flagOn),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(internalGatewayRefusal),
  });
});

test("with golden-path-ingress-limit on and no database operator values, the render is refused, naming the namespace value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      "--set",
      "features.golden-path-ingress-limit=true",
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databaseOperatorNamespaceRefusal),
  });
});

test("with golden-path-ingress-limit on and an empty database operator namespace, the render is refused, naming the namespace value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      ...flagOn,
      ...databaseOperator("", "cnpg.io/cluster"),
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databaseOperatorNamespaceRefusal),
  });
});

test("with golden-path-ingress-limit on and an empty database pod label, the render is refused, naming the pod label value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      ...flagOn,
      ...databaseOperator("cnpg-system", ""),
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databasePodLabelRefusal),
  });
});

test("with golden-path-ingress-limit off the render is identical to one with the flag unset, and renders no NetworkPolicy", async () => {
  const unset = await renderArgs(...workload, ...sharedGateway);
  const off = await renderArgs(...workload, ...sharedGateway, ...flagOff);
  expect(off).toBe(unset);
  expect(documents(unset)).toHaveLength(0);
});
