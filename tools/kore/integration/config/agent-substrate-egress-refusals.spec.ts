import { execFile } from "node:child_process";
import { BlockList, isIPv4 } from "node:net";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  containers,
  envoy,
  gateway,
  hostList,
  object,
  rendered,
  type Manifest,
} from "./agent-substrate-egress-support.js";

const nodeAddress = "$(NODE_IP)";

interface Range {
  address_prefix: string;
  prefix_len: number;
}

interface Selector {
  matchLabels?: Record<string, string>;
  matchExpressions?: { key: string; operator: string; values?: string[] }[];
}

interface Policy extends Manifest {
  spec?: Manifest["spec"] & { podSelector?: Selector };
}

async function refusedRanges(): Promise<Range[]> {
  const ranges: Range[] = [];
  JSON.stringify(await envoy(hostList(["claude.ai"])), (key, value) => {
    if (key === "ranges") {
      ranges.push(...(value as Range[]));
    }
    return value as unknown;
  });
  return ranges;
}

async function refuses(): Promise<(address: string) => boolean> {
  const list = new BlockList();
  for (const {
    address_prefix: address,
    prefix_len: length,
  } of await refusedRanges()) {
    if (isIPv4(address)) {
      list.addSubnet(address, length, "ipv4");
    }
  }
  return (address) => list.check(address, "ipv4");
}

function selects(selector: Selector, labels: Record<string, string>): boolean {
  const matched = Object.entries(selector.matchLabels ?? {}).every(
    ([key, value]) => labels[key] === value,
  );
  return (
    matched &&
    (selector.matchExpressions ?? []).every(({ key, operator, values }) => {
      const value = labels[key];
      if (operator === "Exists") {
        return value !== undefined;
      }
      const held = value !== undefined && values!.includes(value);
      return operator === "In" ? held : !held;
    })
  );
}

test.each([
  ["a node or a service", "10.43.0.1"],
  ["a pod", "10.42.1.7"],
  ["a private network", "172.20.0.9"],
  ["a home network", "192.168.1.1"],
  ["a shared carrier network", "100.64.3.3"],
  ["loopback", "127.0.0.1"],
  ["link-local", "169.254.1.1"],
  ["cloud metadata", "169.254.169.254"],
  ["cloud metadata at a public address", "168.63.129.16"],
])("refuses %s after the name is resolved: %s", async (_kind, address) => {
  expect((await refuses())(address)).toBe(true);
});

test.each(["93.184.216.34", "160.79.104.10"])(
  "does not refuse the public address %s",
  async (address) => {
    expect((await refuses())(address)).toBe(false);
  },
);

test("resolves each name over IPv4 only, so it dials no IPv6 address", async () => {
  const families: unknown[] = [];
  JSON.stringify(await envoy(hostList(["claude.ai"])), (key, value) => {
    if (key === "dns_lookup_family") {
      families.push(value);
    }
    return value as unknown;
  });
  expect(families.length).toBeGreaterThan(0);
  expect(new Set(families)).toEqual(new Set(["V4_ONLY"]));
});

test("lets the gateway connect to IPv4 addresses only", async () => {
  const policy = await object("NetworkPolicy/atenet-egress-outbound");
  const blocks = JSON.stringify(policy.spec!.egress).match(/"cidr":"[^"]+"/g);
  expect(blocks).toEqual(['"cidr":"0.0.0.0/0"']);
});

test.each(["::1", "[::1]", "[fd00::1]", "::ffff:10.0.0.1", "fe80::1"])(
  "refuses the IPv6 literal %s as a listed host",
  async (host) => {
    await expect(rendered(hostList([host]))).rejects.toThrow(
      "Write one full host name in lower case",
    );
  },
);

test("accepts a name of the cluster in the list and still refuses the addresses of the cluster and of the node, so that a proof can test the address refusal alone", async () => {
  const names = hostList([
    "kubernetes.default.svc.cluster.local",
    "10-42-0-5.ate-system.pod.cluster.local",
  ]);
  const config = JSON.stringify(await envoy(names));
  expect(config).toContain("10-42-0-5.ate-system.pod.cluster.local");
  for (const range of ["10.0.0.0", nodeAddress]) {
    expect(config).toContain(`"address_prefix":"${range}"`);
  }
});

test("refuses the address of its own node, which it takes from the pod status and not from git", async () => {
  const running = (await containers()).find(({ name }) => name === "envoy")!;
  expect(running.env).toEqual([
    {
      name: "NODE_IP",
      valueFrom: { fieldRef: { fieldPath: "status.hostIP" } },
    },
  ]);
  expect(await refusedRanges()).toContainEqual({
    address_prefix: nodeAddress,
    prefix_len: 32,
  });
});

test("holds its Envoy configuration in the pod template, where the kubelet puts in the node address", async () => {
  const running = (await containers()).find(({ name }) => name === "envoy")!;
  expect(running.args).not.toContain("-c");
  const config = await object(`ConfigMap/${gateway}`);
  expect(Object.keys(config.data!)).not.toContain("envoy.yaml");
});

async function nodeAddressCheck() {
  return (await containers()).find(({ name }) => name === "node-address")!;
}

async function checkedAt(address: string) {
  const [command, ...args] = (await nodeAddressCheck()).command!;
  return promisify(execFile)(command!, args, { env: { NODE_IP: address } });
}

test("checks the node address from the pod status before Envoy starts", async () => {
  const pod = (await object(`Deployment/${gateway}`)).spec!.template!.spec;
  expect(pod.initContainers!.map(({ name }) => name)).toEqual(["node-address"]);
  expect((await nodeAddressCheck()).env).toEqual([
    {
      name: "NODE_IP",
      valueFrom: { fieldRef: { fieldPath: "status.hostIP" } },
    },
  ]);
});

test.each([
  "",
  "fd00::1",
  "2001:db8:1:2:3:4:5:6",
  "::ffff:10.0.0.1",
  "garbage",
  "*.*.*.*",
  "256.1.1.1",
  "010.0.0.1",
  "10.0.0",
  "10.0.0.1.",
  "10.0.0.1.2",
  "10.0.0.1 ",
])(
  "does not start the gateway when the node address is %j, and says what to do",
  async (address) => {
    await expect(checkedAt(address)).rejects.toMatchObject({
      code: 1,
      stderr: `status.hostIP of this pod is "${address}", which is not an IPv4 address. The egress gateway refuses the address of its own node by an IPv4 rule, so it does not start. Run it on a node whose first address is IPv4: see the column INTERNAL-IP of kubectl get nodes -o wide.\n`,
    });
  },
);

test.each(["10.42.0.1", "192.168.1.250", "203.0.113.7", "255.255.255.255"])(
  "lets the gateway start when the node address is %s",
  async (address) => {
    await expect(checkedAt(address)).resolves.toMatchObject({ stderr: "" });
  },
);

test.each(["port", "ports", "anyHost"])(
  "refuses the setting egress.%s, because the gateway passes on port 443 to listed names and only the port of each grant",
  async (setting) => {
    await expect(rendered(["--set", `egress.${setting}=8080`])).rejects.toThrow(
      `egress.${setting} is not a setting. Set egress.hosts, egress.nodeRanges, egress.grants or egress.serviceCidr. The gateway passes on port 443 to listed names and on the port of each grant.`,
    );
  },
);

async function admissions() {
  const selecting = ((await rendered()) as Policy[]).filter(
    ({ kind, metadata, spec }) =>
      kind === "NetworkPolicy" &&
      metadata.namespace === "ate-system" &&
      selects(spec!.podSelector!, { app: gateway }),
  );
  return selecting.flatMap(({ metadata, spec }) =>
    (spec!.ingress ?? []).map((rule) => ({ policy: metadata.name, rule })),
  );
}

async function admits(namespace: string): Promise<boolean> {
  const pod = { "ate.dev/worker-pool": "sandboxes" };
  const home = { "kubernetes.io/metadata.name": namespace };
  return (await admissions()).some(({ rule }) =>
    (
      (rule as { from?: Record<string, Selector | undefined>[] }).from ?? [{}]
    ).some(
      ({ namespaceSelector, podSelector }) =>
        (!namespaceSelector || selects(namespaceSelector, home)) &&
        (!podSelector || selects(podSelector, pod)),
    ),
  );
}

test.each(["default", "kube-system", "ate-system", "agent-runtime"])(
  "refuses a pod of the namespace %s that has the worker label",
  async (namespace) => {
    expect(await admits(namespace)).toBe(false);
  },
);

test("admits a pod of agent-sandbox-workers that has the worker label", async () => {
  expect(await admits("agent-sandbox-workers")).toBe(true);
});

test("admits no caller to any port of the gateway but a sandbox worker", async () => {
  expect(await admissions()).toEqual([
    {
      policy: gateway,
      rule: {
        from: [
          {
            namespaceSelector: {
              matchLabels: {
                "kubernetes.io/metadata.name": "agent-sandbox-workers",
              },
            },
            podSelector: {
              matchExpressions: [
                { key: "ate.dev/worker-pool", operator: "Exists" },
              ],
            },
          },
        ],
        ports: [{ protocol: "TCP", port: "https" }],
      },
    },
  ]);
});

test.each([
  "*",
  "*.anthropic.com",
  "10.0.0.1",
  "localhost",
  "API.anthropic.com",
  "api.anthropic.com.",
  "api.anthropic.com:443",
  "api.anthropic.com:8080",
])("refuses %j in egress.hosts, and says what to write", async (host) => {
  await expect(rendered(hostList(["claude.ai", host]))).rejects.toThrow(
    `egress.hosts holds "${host}". Write one full host name in lower case, such as api.example.com: no wildcard, no IP address, no port and no dot at the end.`,
  );
});

test("refuses an egress.hosts that is not a list, and says what to write", async () => {
  await expect(rendered(hostList("claude.ai"))).rejects.toThrow(
    "egress.hosts is not a list. Write a list of full host names, or [] to let nothing out.",
  );
});

test.each(["203.0.113.7/32", null])(
  "refuses an egress.nodeRanges of %j, which is not a list, and says what to write",
  async (ranges) => {
    await expect(
      rendered(["--set-json", `egress.nodeRanges=${JSON.stringify(ranges)}`]),
    ).rejects.toThrow(
      "egress.nodeRanges is not a list. Write a list of IPv4 ranges, such as [203.0.113.7/32], or [].",
    );
  },
);
