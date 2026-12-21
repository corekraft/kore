import assert from "node:assert/strict";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  EGRESS_TEMPLATE,
  EGRESS_VARIABLE,
  renderWith,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";

const NAMESPACE_VARIABLE = "agent_runner_spike_kata_privileged_namespace";
const PRIVATE_RANGES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "169.254.0.0/16",
  "100.64.0.0/10",
];

interface Peer {
  readonly namespaceSelector?: { matchLabels?: Record<string, string> };
  readonly podSelector?: { matchLabels?: Record<string, string> };
  readonly ipBlock?: { cidr?: string; except?: string[] };
}

interface EgressRule {
  readonly to?: Peer[];
  readonly ports?: { protocol?: string; port?: number }[];
}

interface NetworkPolicy {
  readonly apiVersion: string;
  readonly kind: string;
  readonly metadata: { name?: string; namespace?: string };
  readonly spec: {
    podSelector?: unknown;
    policyTypes?: string[];
    ingress?: unknown[];
    egress?: EgressRule[];
  };
}

function isNetworkPolicy(value: unknown): value is NetworkPolicy {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "NetworkPolicy" &&
    "spec" in value &&
    typeof value.spec === "object"
  );
}

async function renderedText(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  return renderWith(EGRESS_TEMPLATE, overrides);
}

async function policy(
  overrides: Record<string, unknown> = {},
): Promise<NetworkPolicy> {
  const documents = parseAllDocuments(await renderedText(overrides));
  assert.equal(
    documents.length,
    1,
    `${EGRESS_TEMPLATE} must hold exactly one Kubernetes object, the NetworkPolicy`,
  );
  const object: unknown = documents[0]?.toJS();
  assert.ok(
    isNetworkPolicy(object),
    `${EGRESS_TEMPLATE} must hold a NetworkPolicy with a spec`,
  );
  return object;
}

async function egressRules(): Promise<EgressRule[]> {
  return (await policy()).spec.egress ?? [];
}

test("the role names the egress policy in a variable and the template takes its name and namespace from the role variables", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[EGRESS_VARIABLE], "agent-runner-spike-priv-egress");
  const object = await policy();
  assert.equal(object.apiVersion, "networking.k8s.io/v1");
  assert.equal(object.kind, "NetworkPolicy");
  assert.equal(object.metadata.name, defaults[EGRESS_VARIABLE]);
  assert.equal(object.metadata.namespace, defaults[NAMESPACE_VARIABLE]);
  const renamed = await policy({
    [EGRESS_VARIABLE]: "other-egress",
    [NAMESPACE_VARIABLE]: "other-namespace",
  });
  assert.equal(renamed.metadata.name, "other-egress");
  assert.equal(
    renamed.metadata.namespace,
    "other-namespace",
    "a hard-coded name or namespace would leave the policy outside the namespace of the role",
  );
});

test("the policy selects every pod of the namespace and lists Ingress in policyTypes, so no pod accepts a connection", async () => {
  const { spec } = await policy();
  assert.deepEqual(spec.podSelector, {});
  assert.deepEqual([...(spec.policyTypes ?? [])].sort(), ["Egress", "Ingress"]);
});

test("the template holds no ingress key, so the rendered object matches the live object and check mode shows no change", async () => {
  const { spec } = await policy();
  assert.equal(
    Object.hasOwn(spec, "ingress"),
    false,
    "the API server drops an empty ingress list, so a template with the key never reaches changed=0; remove the ingress key from the template and keep Ingress in policyTypes",
  );
  assert.doesNotMatch(await renderedText(), /^\s*ingress\s*:/m);
});

test("the policy holds exactly two egress rules, and the first reaches only the cluster DNS on port 53", async () => {
  const rules = await egressRules();
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0], {
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": "kube-system" },
        },
        podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
      },
    ],
    ports: [
      { protocol: "UDP", port: 53 },
      { protocol: "TCP", port: 53 },
    ],
  });
});

test("the second egress rule allows the internet only on TCP 80 and TCP 443, and excepts, in this order, the five private ranges that hold the node and the API", async () => {
  const rule = (await egressRules())[1];
  assert.deepEqual(rule, {
    to: [{ ipBlock: { cidr: "0.0.0.0/0", except: PRIVATE_RANGES } }],
    ports: [
      { protocol: "TCP", port: 80 },
      { protocol: "TCP", port: 443 },
    ],
  });
});

test("the policy opens no port beyond DNS on 53 and the web on 80 and 443, so the node ports 22, 6443 and 10250 stay closed on every address", async () => {
  const text = await renderedText();
  const ports = (await egressRules()).flatMap((rule) => rule.ports ?? []);
  assert.deepEqual(
    ports.map((entry) => `${entry.protocol}/${entry.port}`),
    ["UDP/53", "TCP/53", "TCP/80", "TCP/443"],
  );
  for (const closed of ["22", "6443", "10250"]) {
    assert.ok(
      !new RegExp(`port: ${closed}\\b`).test(text),
      `the policy must not open port ${closed}`,
    );
  }
  const internet = (await egressRules())[1];
  assert.ok(
    !("ports" in (internet ?? {})) ||
      (internet?.ports ?? []).every((entry) => entry.protocol === "TCP"),
    "the internet rule opens no UDP port",
  );
});

test("the policy has no rule for the model proxy, the node, the API port or an address of the private ranges", async () => {
  const text = await renderedText();
  for (const forbidden of ["10.242.0.1", "18080", "6443", "10.0.0.1"]) {
    assert.ok(
      !text.includes(forbidden),
      `the policy must not name ${forbidden}; a guest in this namespace needs no way to the node, the API or the proxy`,
    );
  }
  const blocks = (await egressRules()).flatMap((rule) => rule.to ?? []);
  const allowed = blocks.filter((peer) => peer.ipBlock !== undefined);
  assert.equal(allowed.length, 1);
  assert.equal(allowed[0]?.ipBlock?.cidr, "0.0.0.0/0");
});
