import { expect, test } from "vitest";
import {
  rendered,
  upstream,
  workers,
  type Manifest,
} from "./agent-substrate-upstream-render-support.js";

const agentRuntime = {
  namespaceSelector: {
    matchLabels: { "kubernetes.io/metadata.name": "agent-runtime" },
  },
  podSelector: {
    matchLabels: { "app.kubernetes.io/name": "agent-runtime" },
  },
};

const setupJob = {
  namespaceSelector: {
    matchLabels: {
      "kubernetes.io/metadata.name": "agent-runtime-substrate-setup",
    },
  },
  podSelector: { matchLabels: { app: "substrate-setup" } },
};

const setupJobOnTheBootstrapList = [
  "--set",
  "apiServer.bootstrapOwners={system:serviceaccount:agent-runtime-substrate-setup:substrate-setup}",
  "--set",
  `setup.image=ghcr.io/corekraft/agent-runtime/service@sha256:${"b".repeat(64)}`,
];

async function networkPolicies(
  manifests: Promise<Manifest[]>,
  namespace = "ate-system",
): Promise<Record<string, Manifest>> {
  return Object.fromEntries(
    (await manifests)
      .filter(
        ({ kind, metadata }) =>
          kind === "NetworkPolicy" && metadata.namespace === namespace,
      )
      .map((policy) => [policy.metadata.name, policy]),
  );
}

const installedPolicies = (namespace?: string, ...values: string[]) =>
  networkPolicies(rendered("platform-substrate", ...values), namespace);
const upstreamPolicies = () => networkPolicies(upstream("platform-substrate"));

export function workerPolicyTests() {
  test("lets a worker pod reach only the egress gateway and the cluster names, and be reached only by the router", async () => {
    const gateway = (app: string) => ({
      namespaceSelector: {
        matchLabels: { "kubernetes.io/metadata.name": "ate-system" },
      },
      podSelector: { matchLabels: { app } },
    });
    const tcp = (port: number) => ({ protocol: "TCP", port });
    const installed = Object.values(await installedPolicies(workers));
    expect(
      installed.map(({ metadata, spec }) => [metadata.name, spec]),
    ).toEqual([
      ["default-deny", { podSelector: {}, policyTypes: ["Ingress", "Egress"] }],
      [
        "worker-pods",
        {
          podSelector: {
            matchExpressions: [
              { key: "ate.dev/worker-pool", operator: "Exists" },
            ],
          },
          policyTypes: ["Ingress", "Egress"],
          ingress: [
            { from: [gateway("atenet-router")], ports: [tcp(443), tcp(8443)] },
          ],
          egress: [
            { to: [gateway("atenet-egress")], ports: [tcp(443), tcp(8443)] },
            {
              to: [
                {
                  namespaceSelector: {
                    matchLabels: {
                      "kubernetes.io/metadata.name": "kube-system",
                    },
                  },
                  podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
                },
              ],
              ports: [{ protocol: "UDP", port: 53 }, tcp(53)],
            },
          ],
        },
      ],
    ]);
  });
}

export function callerPolicyTests() {
  test("lets only agent-runtime, beside the parts of Substrate, reach the Substrate API, on its API port", async () => {
    const api = (await installedPolicies())["ate-api-server"]!;
    expect(api.spec!.ingress![0]!.from).toEqual([
      {
        podSelector: {
          matchExpressions: [
            {
              key: "app",
              operator: "In",
              values: [
                "ate-controller",
                "atelet",
                "atenet-egress",
                "atenet-router",
              ],
            },
          ],
        },
      },
      agentRuntime,
      setupJob,
    ]);
    expect(api.spec!.ingress![0]!.ports).toEqual([
      { protocol: "TCP", port: 443 },
    ]);
    expect(api.spec!.ingress![0]!.ports).toEqual([
      { protocol: "TCP", port: 443 },
    ]);
  });

  test("lets only agent-runtime reach the router of the agent sandboxes", async () => {
    const router = (await installedPolicies())["atenet-router"]!;
    const original = (await upstreamPolicies())["atenet-router"]!;
    expect(router.spec!.ingress).toEqual([
      { ...original.spec!.ingress![0], from: [agentRuntime] },
    ]);
  });

  test.each([
    ["the default bootstrap list", [], [agentRuntime]],
    [
      "the setup Job on the bootstrap list",
      setupJobOnTheBootstrapList,
      [agentRuntime, setupJob],
    ],
  ])(
    "with %s, opens the router to agent-runtime alone, and the Substrate API to the callers of that list alone",
    async (_list, values, callers) => {
      const policies = await installedPolicies(undefined, ...values);
      const beyondSubstrate = (name: string) =>
        policies[name]!.spec!.ingress!.map(({ from }) =>
          from?.filter(
            (peer) => Object.keys(peer as object).join() !== "podSelector",
          ),
        );
      expect(beyondSubstrate("atenet-router")).toEqual([[agentRuntime]]);
      expect(beyondSubstrate("ate-api-server")).toEqual([callers, []]);
    },
  );

  installedPolicyTests();
}

function installedPolicyTests() {
  test("admits to atelet only ate-api-server, on its API port, and names a source in each rule", async () => {
    const policies = Object.values(await installedPolicies());
    const onAtelet = policies.filter(({ spec }) => {
      const selector = spec!["podSelector"] as Record<string, unknown>;
      const labels = selector["matchLabels"] as { app?: string } | undefined;
      return Object.keys(selector).length === 0 || labels?.app === "atelet";
    });
    expect(onAtelet.flatMap(({ spec }) => spec!.ingress ?? [])).toEqual([
      {
        from: [{ podSelector: { matchLabels: { app: "ate-api-server" } } }],
        ports: [{ protocol: "TCP", port: "grpc" }],
      },
    ]);
    const rules = policies.flatMap(({ spec }) => spec!.ingress ?? []);
    expect(rules.filter(({ from }) => !from?.length)).toEqual([]);
  });

  test("changes no other network policy of upstream, and leaves out the two that it must not install", async () => {
    const changed = ["ate-api-server", "atenet-router", "atenet-egress"];
    const added = [
      "ate-golden-store",
      "atenet-egress-outbound",
      "golden-digest",
    ];
    const others = (all: Record<string, Manifest>) =>
      Object.entries(all).filter(([name]) => !changed.includes(name));
    const installed = await installedPolicies();
    const {
      "ate-idp-server": identity,
      "ate-system-observability": open,
      ...original
    } = await upstreamPolicies();
    expect(identity).toBeDefined();
    expect(open!.spec!.ingress![0]).not.toHaveProperty("from");
    expect(Object.keys(installed).sort()).toEqual(
      [...Object.keys(original), ...added].sort(),
    );
    expect(others(installed).filter(([name]) => !added.includes(name))).toEqual(
      others(original),
    );
    expect(installed["ate-api-server"]!.spec!.ingress!.slice(1)).toEqual(
      original["ate-api-server"]!.spec!.ingress!.slice(1),
    );
  });
}
