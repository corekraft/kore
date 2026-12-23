import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const enabled = ["--set", "sandboxNetwork.enabled=true"];

interface EgressRule {
  to?: Record<string, unknown>[];
  ports?: { protocol: string; port: number }[];
}

interface NetworkPolicy {
  kind: string;
  metadata: { name: string; namespace: string };
  spec: {
    podSelector: unknown;
    policyTypes: string[];
    ingress?: unknown[];
    egress?: EgressRule[];
  };
}

const dnsRule: EgressRule = {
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
};

async function policies(...args: string[]): Promise<NetworkPolicy[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(root, "apps/agent-runtime/charts/workload"),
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
  const found = await policies(...enabled, ...args);
  expect(found, "the chart renders exactly one NetworkPolicy").toHaveLength(1);
  return found[0]!;
}

function allow(...entries: unknown[]): string[] {
  return ["--set-json", `egressAllow=${JSON.stringify(entries)}`];
}

test("the chart renders a NetworkPolicy that selects the pods with the label kore.dev/sandbox and has the policyTypes Ingress and Egress", async () => {
  const rendered = await policy();
  expect(rendered.metadata).toMatchObject({
    name: "agent-sandbox-default-deny",
    namespace: "agent-sandboxes",
  });
  expect(rendered.spec.podSelector).toEqual({
    matchExpressions: [{ key: "kore.dev/sandbox", operator: "Exists" }],
  });
  expect(rendered.spec.policyTypes).toEqual(["Ingress", "Egress"]);
});

test("the policy has no ingress rule and, by default, no egress rule except DNS to kube-dns on port 53", async () => {
  const { spec } = await policy();
  expect(spec.ingress).toBeUndefined();
  expect(spec.egress).toEqual([dnsRule]);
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
  expect(spec.egress).toEqual([dnsRule, ...entries]);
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
  expect(spec.egress).toEqual([dnsRule, ...entries]);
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
  expect(spec.egress).toEqual([dnsRule, ...entries]);
});

test("refuses a range that overlaps a cloud metadata address of IPv6", async () => {
  await refuses(
    ["fd00:ec2::254/128", "FD00:0EC2::/48", "fd20:ce::254/128"],
    /hold cloud metadata addresses/,
  );
});

test("a setting cannot lower the shortest prefix that the chart permits", async () => {
  await Promise.all(
    [
      ["0.0.0.0/1", "ipv4=1"],
      ["10.0.0.0/8", "ipv4=-1"],
      ["fd00::/16", "ipv6=16"],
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

test("refuses a shortest prefix below 1 or above the length of an address", async () => {
  await Promise.all(
    [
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
  expect(spec.egress).toEqual([dnsRule, ...entries]);
});

test("with the default values the chart renders no NetworkPolicy from sandbox-network.yaml", async () => {
  expect(await policies()).toEqual([]);
  expect(await policies(...enabled)).toHaveLength(1);
});
