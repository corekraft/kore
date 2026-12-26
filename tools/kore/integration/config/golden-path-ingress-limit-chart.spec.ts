import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  databaseOperator,
  externalGateway,
  flagOn,
  internalGateway,
  listenerSets,
  meshProbe,
  probeAddress,
  renderArgs,
  sharedExternalParent,
  sharedGateway,
  workload,
} from "./golden-path-ingress-limit-support.js";

const gatewayNameLabel = "gateway.networking.k8s.io/gateway-name";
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

test("with golden-path-ingress-limit off the render is identical to one with the flag unset, and renders no NetworkPolicy", async () => {
  const unset = await renderArgs(...workload, ...sharedGateway);
  const off = await renderArgs(...workload, ...sharedGateway, ...flagOff);
  expect(off).toBe(unset);
  expect(documents(unset)).toHaveLength(0);
});
