import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { approvedImageList, loadRepository } from "../../src/config/index.js";
import {
  containers,
  envoy,
  envoyConfig,
  gateway,
  id,
  object,
  rendered,
  renderText,
  upstream,
  type Envoy,
} from "./agent-substrate-egress-support.js";

const refusedRanges = [
  "0.0.0.0/8",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "168.63.129.16/32",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "100.64.0.0/10",
  "192.0.0.0/24",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
];

const nodeRange = "203.0.113.7/32";
const withNode = ["--set-json", `egress.nodeRanges=["${nodeRange}"]`];

interface DnsCache {
  dns_lookup_family: string;
  resolved_address_filter: {
    ranges: { address_prefix: string; prefix_len: number }[];
  };
}

function dnsCaches(config: Envoy): DnsCache[] {
  const caches: DnsCache[] = [];
  JSON.stringify(config, (key, value) => {
    if (key === "dns_cache_config") {
      caches.push(value as DnsCache);
    }
    return value as unknown;
  });
  return caches;
}

test("installs the service account and the service of the gateway as upstream wrote them", async () => {
  const names = [`ServiceAccount/${gateway}`, `Service/${gateway}`];
  const manifests = await rendered();
  for (const name of names) {
    expect(
      manifests.find((manifest) => id(manifest) === name),
      name,
    ).toEqual((await upstream()).find((manifest) => id(manifest) === name));
  }
});

test("runs Envoy and the policy server from approved images pinned by digest, with equal memory request and limit and a CPU limit, and no certificate minter", async () => {
  const approved = approvedImageList(await loadRepository("local")).map(
    (entry) => entry.image,
  );
  const running = await containers();
  expect(running.map(({ name, resources }) => ({ name, resources }))).toEqual([
    {
      name: "node-address",
      resources: {
        requests: { cpu: "100m", memory: "512Mi" },
        limits: { cpu: "1", memory: "512Mi" },
      },
    },
    {
      name: "envoy",
      resources: {
        requests: { cpu: "100m", memory: "512Mi" },
        limits: { cpu: "1", memory: "512Mi" },
      },
    },
    {
      name: "ext-proc",
      resources: {
        requests: { cpu: "100m", memory: "256Mi" },
        limits: { cpu: "500m", memory: "256Mi" },
      },
    },
  ]);
  for (const { image } of running) {
    expect(image).toMatch(/:v1\.1\.0@sha256:[0-9a-f]{64}$/);
    expect(approved).toContain(image);
  }
});

test("runs each container of the gateway as a user that is not root, with no capability and no escalation", async () => {
  expect(
    (await containers()).map(({ name, securityContext }) => ({
      name,
      escalation: securityContext!.allowPrivilegeEscalation,
      nonRoot: securityContext!.runAsNonRoot,
      dropped: securityContext!.capabilities!.drop,
    })),
  ).toEqual(
    ["node-address", "envoy", "ext-proc"].map((name) => ({
      name,
      escalation: false,
      nonRoot: true,
      dropped: ["ALL"],
    })),
  );
});

test.each([
  ["a host of the list", ["--set-json", 'egress.hosts=["claude.ai"]']],
  ["a node range", withNode],
])(
  "restarts the gateway when %s changes, so the first start of a rule is the final rule",
  async (_change, values) => {
    const stamp = async (change: string[] = []) =>
      (await object(`Deployment/${gateway}`, change)).spec!.template!.metadata!
        .annotations!["checksum/config"];
    expect(await stamp(values)).not.toBe(await stamp());
    expect(await stamp(values)).toBe(await stamp(values));
  },
);

test("restarts the gateway on each change of its configuration", async () => {
  const config = await envoyConfig();
  const pod = (await object(`Deployment/${gateway}`)).spec!.template!;
  expect(pod.metadata!.annotations!["checksum/config"]).toBe(
    createHash("sha256").update(config).digest("hex"),
  );
});

test("logs from the policy server only errors, which hold no destination, and serves no upstream certificate", async () => {
  const args = (await containers()).find(
    ({ name }) => name === "ext-proc",
  )!.args!;
  expect(args).toContain("--log-level=error");
  expect(
    args.filter((arg) =>
      /^--(client-cert-sds-uds-path|token-exchange-ca-file|credential-provider)/.test(
        arg,
      ),
    ),
  ).toEqual([]);
});

const credentialProviderOn = [
  "--set",
  "features.egress-credential-provider=true",
];
const credentialProviderOff = [
  "--set",
  "features.egress-credential-provider=false",
];
const credentialProviderArguments = [
  "--credential-provider-name=kore",
  "--credential-provider-address=credential-provider.kore-credential-provider.svc:8443",
  "--credential-provider-server-name=credential-provider.kore-credential-provider.svc",
  "--credential-provider-ca-file=/run/servicedns.podcert.ate.dev/trust-bundle.pem",
  "--credential-provider-client-cert=/run/podidentity.podcert.ate.dev/credential-bundle.pem",
];

async function extProcArgs(values: string[] = []): Promise<string[]> {
  return (await containers(values)).find(({ name }) => name === "ext-proc")!
    .args!;
}

test("names the credential provider in the arguments of ext-proc when its flag is on, as five arguments after the log level", async () => {
  expect(await extProcArgs(credentialProviderOn)).toEqual([
    ...(await extProcArgs()),
    ...credentialProviderArguments,
  ]);
});

test("renders the gateway byte-equal to its render without the flag when the flag is off", async () => {
  expect(await renderText(credentialProviderOff)).toBe(await renderText());
  expect(await extProcArgs(credentialProviderOff)).toEqual(
    await extProcArgs(),
  );
});

test("changes no line of the gateway when its flag is on, other than the five credential arguments", async () => {
  const withoutArguments = (await renderText(credentialProviderOn))
    .split("\n")
    .filter((line) => !/--credential-provider-/.test(line));
  expect(withoutArguments).toEqual((await renderText()).split("\n"));
});

test("gives the gateway only the certificate entry of the actor CA, and no key of any CA", async () => {
  const pod = (await object(`Deployment/${gateway}`)).spec!.template!.spec;
  expect(pod.volumes!.map(({ name }) => name)).toEqual([
    "config",
    "drain-signal",
    "servicedns",
    "podidentity",
    "actor-id-ca-certs",
  ]);
  expect(pod.volumes!.find(({ name }) => name === "actor-id-ca-certs")).toEqual(
    {
      name: "actor-id-ca-certs",
      secret: {
        secretName: "actor-id-ca-pool",
        items: [{ key: "ca.crt", path: "ca.crt" }],
      },
    },
  );
  expect(JSON.stringify(pod)).not.toContain("egress-mitm-ca-pool");
});

test("binds no role to the gateway, so it reads no Secret", async () => {
  const bindings = (await rendered()).filter(({ subjects }) =>
    subjects?.some(({ name }) => name === gateway),
  );
  expect(bindings.map(id)).toEqual([]);
});

test("gives no identity of agent-runtime a right in the cluster, so it cannot change the gateway or its policies", async () => {
  const bindings = (await rendered()).filter(({ subjects }) =>
    subjects?.some(({ namespace }) => namespace === "agent-runtime"),
  );
  expect(bindings.map(id)).toEqual([]);
});

test("asks no trust bundle of the certificate authority that could open traffic", async () => {
  expect(JSON.stringify(await rendered())).not.toContain("egress-mitm.ate.dev");
});

test("gives no gateway identity the role that mints actor tokens and certificates", async () => {
  const api = (await object("Deployment/ate-api-server")).spec!.template!.spec;
  expect(
    api.containers
      .flatMap(({ args }) => args ?? [])
      .filter((arg) => arg.startsWith("--egress-gateway-spiffe-id")),
  ).toEqual(["--egress-gateway-spiffe-id="]);
});

test("admits the gateway only from worker pods of the namespace agent-sandbox-workers", async () => {
  expect((await object(`NetworkPolicy/${gateway}`)).spec!.ingress).toEqual([
    {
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
  ]);
});

test("lets the gateway reach only cluster DNS, the Substrate API and public addresses on TCP port 443", async () => {
  expect((await object(`NetworkPolicy/${gateway}-outbound`)).spec).toEqual({
    podSelector: { matchLabels: { app: gateway } },
    policyTypes: ["Egress"],
    egress: [
      {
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
      },
      {
        to: [{ podSelector: { matchLabels: { app: "ate-api-server" } } }],
        ports: [{ protocol: "TCP", port: 443 }],
      },
      {
        to: [{ ipBlock: { cidr: "0.0.0.0/0", except: refusedRanges } }],
        ports: [{ protocol: "TCP", port: 443 }],
      },
    ],
  });
});

test("resolves over IPv4 only, and refuses each private, link-local, loopback and reserved address that a name resolves to", async () => {
  const caches = dnsCaches(
    await envoy(["--set-json", 'egress.hosts=["claude.ai"]']),
  );
  expect(caches).toHaveLength(2);
  expect(caches[1]).toEqual(caches[0]);
  expect(caches[0]!.dns_lookup_family).toBe("V4_ONLY");
  const ranges = caches[0]!.resolved_address_filter.ranges.map(
    ({ address_prefix: address, prefix_len: length }) => `${address}/${length}`,
  );
  expect(ranges).toEqual(expect.arrayContaining(refusedRanges));
});

test("refuses the node ranges of an environment in Envoy and in the network policy, and removes no range", async () => {
  const [cache] = dnsCaches(await envoy(withNode));
  expect(cache!.resolved_address_filter.ranges).toContainEqual({
    address_prefix: "203.0.113.7",
    prefix_len: 32,
  });
  const policy = await object(`NetworkPolicy/${gateway}-outbound`, withNode);
  expect(policy.spec!.egress![2]!.to![0]!.ipBlock!.except).toEqual([
    ...refusedRanges,
    nodeRange,
  ]);
});

test.each(["203.0.113.7", "fd00::/8", "0.0.0.0/0x"])(
  "refuses %j in egress.nodeRanges, and says what to write",
  async (range) => {
    await expect(
      rendered(["--set-json", `egress.nodeRanges=["${range}"]`]),
    ).rejects.toThrow(
      `egress.nodeRanges holds "${range}". Write an IPv4 range, such as 203.0.113.7/32.`,
    );
  },
);

test("counts the component ready only when the gateway is available", async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  expect(component.readiness).toContain(`deployment/${gateway}`);
});
