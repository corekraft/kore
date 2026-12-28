import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import {
  allow,
  https,
  inCluster,
  mesh,
  policy,
  serviceRules,
  type EgressRule,
} from "./agent-runtime-network-support.js";

test("the chart renders a NetworkPolicy for the pod of the service, for ingress and egress, with no setting", async () => {
  const rendered = await policy();
  expect(rendered.metadata).toEqual({ name: "agent-runtime" });
  expect(rendered.spec.podSelector).toEqual({
    matchLabels: { "app.kubernetes.io/name": "agent-runtime" },
  });
  expect(rendered.spec.policyTypes).toEqual(["Ingress", "Egress"]);
});

test("the service takes calls from the internal gateway only, and the health probes of its node", async () => {
  const gateway = inCluster(
    "kore-system",
    { "gateway.networking.k8s.io/gateway-name": "kore-gateway" },
    8080,
    mesh,
  );
  const { spec } = await policy();
  expect(spec.ingress).toEqual([
    { from: gateway.to, ports: gateway.ports },
    {
      from: [{ ipBlock: { cidr: "169.254.7.127/32" } }],
      ports: [{ protocol: "TCP", port: 8080 }],
    },
  ]);
});

test("by default the service sends traffic to DNS, the Keycloak keys, telemetry, the Substrate API and atenet-router only", async () => {
  const { spec } = await policy();
  expect(spec.egress).toEqual(serviceRules);
});

test("no rule of the policy is empty or allows all", async () => {
  const { spec } = await policy();
  expect(spec.egress).not.toEqual([]);
  for (const rule of spec.egress ?? []) {
    expect(rule.to?.length).toBeGreaterThan(0);
    expect(rule.ports?.length).toBeGreaterThan(0);
  }
  const ports = [{ protocol: "TCP", port: 443 }];
  const to = [{ ipBlock: { cidr: "192.0.2.1/32" } }];
  const openPeers = [
    {},
    { namespaceSelector: {} },
    { podSelector: {} },
    { namespaceSelector: { matchLabels: {} } },
    {
      namespaceSelector: {
        matchExpressions: [{ key: "x", operator: "DoesNotExist" }],
      },
    },
    { ipBlock: { cidr: "0.0.0.0/0" } },
    { ipBlock: { cidr: "::/0" } },
  ];
  const openEntries = [
    {},
    { to },
    { ports },
    ...openPeers.map((peer) => ({ to: [...to, peer], ports })),
    { to, ports: [{}] },
    { to, ports: [{ protocol: "TCP" }] },
    { to, ports: [{ protocol: "TCP", port: 1, endPort: 65535 }] },
  ];
  await Promise.all(
    openEntries.map((entry) =>
      expect(policy(...allow(entry)), JSON.stringify(entry)).rejects.toThrow(
        /Name a selector with matchLabels or a CIDR that is not \/0 in each peer of to, and one port with no endPort in each item of ports/,
      ),
    ),
  );
});

test("a value in egressAllow in values.yaml adds one egress rule for each entry", async () => {
  const entries: EgressRule[] = [
    {
      to: [{ ipBlock: { cidr: "192.0.2.1/32" } }],
      ports: [{ protocol: "TCP", port: 443 }],
    },
    {
      to: [{ podSelector: { matchLabels: { app: "token-proxy" } } }],
      ports: [{ protocol: "TCP", port: 8080 }],
    },
  ];
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

async function nonprodValues(...extra: string[]): Promise<string[]> {
  const root = await findRoot();
  return [
    "--values",
    join(root, "infra/environments/nonprod/values/agent-runtime.yaml"),
    "--values",
    join(root, "infra/environments/nonprod/flags/agent-runtime.json"),
    ...extra,
  ];
}

test("with the ticket-work flag off, the service sends traffic to the default rules only, though the nonprod values hold a GitHub range", async () => {
  const { spec } = await policy(
    ...(await nonprodValues(
      "--set-json",
      'flags={"agent-runtime.ticket-work":false}',
    )),
  );
  expect(spec.egress).toEqual(serviceRules);
});

test("with the ticket-work flag on in the nonprod flag file, the service sends traffic on port 443 to the one GitHub range that holds both hosts", async () => {
  const { spec } = await policy(...(await nonprodValues()));
  expect(spec.egress).toEqual([
    ...serviceRules,
    { to: [{ ipBlock: { cidr: "140.82.112.0/20" } }], ports: https },
  ]);
});

test("the nonprod values hold the date of the read of the GitHub api list and that one range", async () => {
  const values = parse(
    await readFile(
      join(
        await findRoot(),
        "infra/environments/nonprod/values/agent-runtime.yaml",
      ),
      "utf8",
    ),
  );
  expect(values.githubEgress).toEqual({
    read: "2026-12-26",
    ranges: ["140.82.112.0/20"],
  });
});
