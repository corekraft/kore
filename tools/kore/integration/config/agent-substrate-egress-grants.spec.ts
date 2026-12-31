import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { internalGateway, loadRepository } from "../../src/config/index.js";
import {
  sandboxEgressHelmArgs,
  sandboxGrantsHelmArgs,
} from "../../src/platform/index.js";
import {
  envoy,
  hostList,
  renderText,
  tunnelled,
} from "./agent-substrate-egress-support.js";
import {
  admits,
  cleartextChain,
  cleartextDomains,
  component,
  dnsCaches,
  grantsOff,
  grantsOn,
  listedGrants,
  outboundPolicy,
  replaceGatewayPort,
  root,
  stringValue,
} from "./agent-substrate-egress-grants-support.js";

interface GrantRoute {
  route: { cluster?: string };
  typed_per_filter_config?: Record<
    string,
    { "@type": string; disabled?: boolean }
  >;
}

const grantCluster = "egress_grant_0";
const golden =
  "tools/kore/integration/config/agent-substrate-egress-grants.golden.yaml";

async function grantRoutes(values: string[]): Promise<GrantRoute[]> {
  const chain = await cleartextChain(values);
  const typed = chain!.filters[0]!.typed_config as unknown as {
    route_config: {
      virtual_hosts: { routes: GrantRoute[] }[];
    };
  };
  return typed.route_config.virtual_hosts.map(({ routes }) => routes[0]!);
}

test("renders the gateway byte for byte as before with agent-runtime-grants off and an empty grant list", async () => {
  expect(await renderText(grantsOff)).toBe(await renderText());
  const { environment } = await loadRepository("local", root);
  expect(
    replaceGatewayPort(
      await renderText(grantsOff),
      internalGateway(environment).port,
    ),
  ).toBe(await readFile(join(root, golden), "utf8"));
  expect(await cleartextChain(grantsOff)).toBeUndefined();
  expect(await renderText(grantsOff)).not.toContain("egress_cleartext");
});

test("turns on no grant list while only egress-credential-provider is on", async () => {
  const providerOnly = [
    ...grantsOff,
    "--set",
    "features.egress-credential-provider=true",
  ];
  const [grant] = await listedGrants();

  expect(await renderText(providerOnly)).not.toContain(grant!.host);
  expect(await cleartextChain(providerOnly)).toBeUndefined();
  expect(
    admits(await outboundPolicy(providerOnly), {
      namespace: "kore-credential-provider",
      labels: { app: "made-up-payments" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("admits only the grant host on its Service port and adds its whole outbound policy rule on the pod port when the flag is on", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const listener = await tunnelled(values);
  const matcher = listener.filter_chain_matcher as {
    matcher_tree: { exact_match_map: { map: Record<string, unknown> } };
  };

  expect(await cleartextDomains(values)).toEqual([
    grant!.host,
    `${grant!.host}:80`,
  ]);
  expect(matcher.matcher_tree.exact_match_map.map.cleartext).toEqual(
    stringValue("egress_cleartext"),
  );
  expect(
    (await envoy(values)).static_resources.clusters.map(({ name }) => name),
  ).toContain(grantCluster);
  expect(await outboundPolicy(values)).toContainEqual({
    to: [
      {
        namespaceSelector: {
          matchLabels: {
            "kubernetes.io/metadata.name": "kore-credential-provider",
          },
        },
        podSelector: { matchLabels: { app: "made-up-payments" } },
      },
    ],
    ports: [{ protocol: "TCP", port: 8080 }],
  });
  expect(
    admits(await outboundPolicy(values), {
      namespace: "kore-credential-provider",
      labels: { app: "made-up-payments" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(true);
});

test("keeps the grant host and port out of egress.hosts when the flag is on", async () => {
  const [grant] = await listedGrants();
  const values = [...hostList(["claude.ai"]), ...grantsOn([grant!])];
  const listener = await tunnelled(values);
  const matcher = JSON.stringify(listener.filter_chain_matcher);

  expect(matcher).toContain("claude.ai");
  expect(matcher).not.toContain(grant!.host);
  expect(await cleartextDomains(values)).toEqual([
    grant!.host,
    `${grant!.host}:80`,
  ]);
  expect(
    (await envoy(values)).static_resources.clusters.map(({ name }) => name),
  ).toContain(grantCluster);
});

test("routes the grant host to its fixed address with the name lookup off on that route", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const [route] = await grantRoutes(values);

  expect(route!.route.cluster).toBe(grantCluster);
  expect(
    route!.typed_per_filter_config?.["envoy.filters.http.dynamic_forward_proxy"]
      ?.disabled,
  ).toBe(true);
});

test("admits the grant receiver only by its label on its pod port, not the other pods of its namespace", async () => {
  const [grant] = await listedGrants();
  const egress = await outboundPolicy(grantsOn([grant!]));

  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "made-up-payments" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(true);
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "other" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(false);
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "credential-provider" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(false);
  expect(
    admits(egress, {
      namespace: "ate-system",
      labels: { app: "made-up-payments" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("lists both host forms and admits a grant on a port other than 80", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([{ ...grant!, port: 8080 }]);

  expect(await cleartextDomains(values)).toEqual([
    grant!.host,
    `${grant!.host}:8080`,
  ]);
  expect(
    admits(await outboundPolicy(values), {
      namespace: "kore-credential-provider",
      labels: { app: "made-up-payments" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(true);
});

test("keeps the loopback refusal of the egress DNS cache while the grant route has no name lookup", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const caches = dnsCaches(await envoy(values));
  const ranges = (name: string) =>
    caches
      .find((cache) => cache.name === name)!
      .resolved_address_filter.ranges.map(
        ({ address_prefix: address, prefix_len: length }) =>
          `${address}/${length}`,
      );

  expect(grant!.host).toBe("made-up-payments.kore-credential-provider.svc");
  expect(grant!.port).toBe(80);
  expect(ranges("egress_dns_cache")).toContain("10.0.0.0/8");
  expect(ranges("egress_dns_cache")).toContain("127.0.0.0/8");
});

test("platform up passes the grant host, Service port, pod port and fixed address as its own value and never in egress.hosts when the flag is on", async () => {
  const [grant] = await listedGrants();
  const repository = await loadRepository("local", root, {
    features: { "agent-runtime-grants": true, "agent-runtime-service": false },
  });
  const off = await loadRepository("local", root, {
    features: { "agent-runtime-grants": false, "agent-runtime-service": false },
  });

  expect(repository.sandboxGrants).toEqual([
    {
      name: grant!.grant,
      host: grant!.host,
      port: grant!.port,
      podPort: grant!.podPort,
      address: grant!.address,
      header: grant!.header,
    },
  ]);
  expect(sandboxGrantsHelmArgs(repository, component)).toEqual([
    "--set-json",
    `egress.grants=${JSON.stringify([{ host: grant!.host, port: grant!.port, podPort: grant!.podPort, address: grant!.address }])}`,
  ]);
  expect(sandboxEgressHelmArgs(repository, component)).toEqual([
    "--set-json",
    "egress.hosts=[]",
  ]);
  expect(sandboxGrantsHelmArgs(repository, component).join(" ")).not.toContain(
    "egress.hosts",
  );
  expect(off.sandboxGrants).toBeUndefined();
  expect(sandboxGrantsHelmArgs(off, component)).toEqual([
    "--set-json",
    "egress.grants=[]",
  ]);
});

test("gives prod an empty grant list, as before, while agent-runtime-grants is off", async () => {
  const repository = await loadRepository("prod", root, {
    features: { "agent-runtime-grants": false, "agent-runtime-service": false },
  });

  expect(sandboxGrantsHelmArgs(repository, component)).toEqual([
    "--set-json",
    "egress.grants=[]",
  ]);
});

test("declares agent-runtime-grants off in local and nonprod in the shape of egress-credential-provider", async () => {
  const manifest = parse(
    await readFile(join(root, "infra/catalog/flags.yaml"), "utf8"),
  ) as {
    flags: {
      name: string;
      kind: string;
      applies: string[];
      notApplicable?: string[];
      reason?: string;
    }[];
  };
  const entry = manifest.flags.find(
    ({ name }) => name === "agent-runtime-grants",
  );
  const like = manifest.flags.find(
    ({ name }) => name === "egress-credential-provider",
  )!;

  expect(entry).toEqual({ ...like, name: "agent-runtime-grants" });
  for (const environment of ["local", "nonprod"]) {
    const overlay = JSON.parse(
      await readFile(
        join(root, `infra/environments/${environment}/environment.yaml`),
        "utf8",
      ),
    ) as { features: Record<string, boolean> };
    expect(overlay.features["agent-runtime-grants"]).toBe(false);
  }
});
