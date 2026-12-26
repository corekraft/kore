import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { substrateRouterPodPort } from "./agent-substrate-upstream-render-support.js";

const run = promisify(execFile);

interface EgressRule {
  to?: Record<string, unknown>[];
  ports?: { protocol: string; port: number }[];
}

interface NetworkPolicy {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec: {
    podSelector: unknown;
    policyTypes: string[];
    ingress?: unknown[];
    egress?: EgressRule[];
  };
}

const mesh = 15008;

function inCluster(
  namespace: string,
  labels: Record<string, string>,
  ...ports: number[]
): EgressRule {
  return {
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": namespace },
        },
        podSelector: { matchLabels: labels },
      },
    ],
    ports: ports.map((port) => ({ protocol: "TCP", port })),
  };
}

const dnsRule: EgressRule = {
  ...inCluster("kube-system", { "k8s-app": "kube-dns" }),
  ports: [
    { protocol: "UDP", port: 53 },
    { protocol: "TCP", port: 53 },
  ],
};

const serviceRules: EgressRule[] = [
  dnsRule,
  inCluster("keycloak", { app: "keycloak" }, 8080, mesh),
  inCluster(
    "observability",
    { "app.kubernetes.io/name": "opentelemetry-collector" },
    4317,
    4318,
    mesh,
  ),
  inCluster("ate-system", { app: "ate-api-server" }, 443, mesh),
  inCluster("ate-system", { app: "atenet-router" }, await substrateRouterPodPort(), mesh),
];

async function policies(...args: string[]): Promise<NetworkPolicy[]> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    ...args,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as NetworkPolicy | null)
    .filter(
      (manifest): manifest is NetworkPolicy =>
        manifest?.kind === "NetworkPolicy",
    );
}

async function policy(...args: string[]): Promise<NetworkPolicy> {
  const found = await policies(...args);
  expect(found, "the chart renders exactly one NetworkPolicy").toHaveLength(1);
  return found[0]!;
}

function allow(...entries: unknown[]): string[] {
  return ["--set-json", `egressAllow=${JSON.stringify(entries)}`];
}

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
      expect(
        policy(...allow(entry)),
        JSON.stringify(entry),
      ).rejects.toThrow(
        /Name a selector with matchLabels or a CIDR that is not \/0 in each peer of to, and one port with no endPort in each item of ports/,
      ),
    ),
  );
});

const https = [{ protocol: "TCP", port: 443 }];

function range(cidr: string): unknown {
  return { to: [{ ipBlock: { cidr } }], ports: https };
}

test("refuses a range in egressAllow that is wider than the limit of the settings", async () => {
  await Promise.all(
    ["0.0.0.0/1", "128.0.0.0/1", "10.0.0.0/15", "169.254.0.0/15", "::/1", "fd00::/47"].map(
      (cidr) =>
        expect(policy(...allow(range(cidr))), cidr).rejects.toThrow(
          /Entry 0 of egressAllow .* egressAllowMinPrefix\.ipv[46]/,
        ),
    ),
  );
});

test("accepts a range at the limit of the settings", async () => {
  const entries = [range("10.20.0.0/16"), range("fd00::/48")];
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("takes the limit of a range from the settings", async () => {
  await expect(
    policy(
      ...allow(range("10.20.0.0/16")),
      "--set",
      "egressAllowMinPrefix.ipv4=24",
    ),
  ).rejects.toThrow(/wider than \/24/);
});

test("refuses each range when the settings hold no limit", async () => {
  await expect(
    policy(
      ...allow(range("0.0.0.0/1")),
      "--set",
      "egressAllowMinPrefix.ipv4=null",
    ),
  ).rejects.toThrow(/Set egressAllowMinPrefix\.ipv4/);
});

async function refuses(
  cidrs: string[],
  message: RegExp,
  ...args: string[]
): Promise<void> {
  await Promise.all(
    cidrs.map((cidr) =>
      expect(policy(...allow(range(cidr)), ...args), cidr).rejects.toThrow(
        message,
      ),
    ),
  );
}

test("refuses a range with a prefix that no address has", async () => {
  await refuses(
    ["10.0.0.0/33", "10.0.0.0/99", "10.0.0.0/+16", "fd00::/129"],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("refuses a range that overlaps the link-local range of the cloud metadata address", async () => {
  await refuses(
    [
      "169.254.0.0/16",
      "169.254.0.0/17",
      "169.254.169.254/32",
      "169.254.1.0/24",
    ],
    /overlaps 169\.254\.0\.0\/16/,
  );
});

test("accepts a range next to the link-local range", async () => {
  const entries = [range("169.253.0.0/16"), range("169.255.0.0/16")];
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("refuses an IPv6 range that can stand for an IPv4 address", async () => {
  await refuses(
    [
      "::ffff:0.0.0.0/96",
      "::ffff:0:0/48",
      "0:0:0:0:0:ffff:a9fe:a9fe/128",
      "::FFFF:10.0.0.1/128",
      "64:ff9b::/96",
    ],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("refuses IPv6 text that is not an address", async () => {
  await refuses(
    [
      "2001:::::::/64",
      "2001:db8:::/64",
      "2001:/48",
      "2001:db8/64",
      "2001:fffff::/64",
      "2001:db8::1::/64",
      "2001:1:2:3:4:5:6:7:8:9/128",
      "2001:1:2:3::4:5:6:7/128",
    ],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("accepts each written form of an IPv6 range", async () => {
  const entries = [
    "2001:db8:1:2:3:4:5:6/128",
    "2001:db8::1/128",
    "2001:db8:1::/48",
    "fd00:ec3::/48",
  ].map(range);
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("refuses a range that overlaps a cloud metadata address of IPv6", async () => {
  await refuses(
    ["fd00:ec2::254/128", "FD00:0EC2::/48", "fd20:ce::254/128"],
    /hold cloud metadata addresses/,
  );
});

test("refuses a shortest prefix setting below the floor of the chart or above the address length", async () => {
  await Promise.all(
    [
      ["0.0.0.0/1", "ipv4=1"],
      ["10.0.0.0/8", "ipv4=-1"],
      ["fd00::/16", "ipv6=16"],
      ["10.0.0.0/32", "ipv4=33"],
      ["fd00::/128", "ipv6=129"],
      ["10.0.0.0/32", "ipv4=0"],
    ].map(([cidr, setting]) =>
      refuses(
        [cidr!],
        /must be a whole number from (16 to 32|48 to 128)/,
        "--set",
        `egressAllowMinPrefix.${setting}`,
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
  const { spec } = await policy(...(await nonprodValues()));
  expect(spec.egress).toEqual(serviceRules);
});

test("with the ticket-work flag on, the service sends traffic on port 443 to the one GitHub range that holds both hosts", async () => {
  const { spec } = await policy(
    ...(await nonprodValues("--set-json", 'flags={"agent-runtime.ticket-work":true}')),
  );
  expect(spec.egress).toEqual([
    ...serviceRules,
    { to: [{ ipBlock: { cidr: "140.82.112.0/20" } }], ports: https },
  ]);
});

test("the nonprod values hold the date of the read of the GitHub api list and that one range", async () => {
  const values = parse(
    await readFile(
      join(await findRoot(), "infra/environments/nonprod/values/agent-runtime.yaml"),
      "utf8",
    ),
  );
  expect(values.githubEgress).toEqual({
    read: "2026-12-26",
    ranges: ["140.82.112.0/20"],
  });
});
