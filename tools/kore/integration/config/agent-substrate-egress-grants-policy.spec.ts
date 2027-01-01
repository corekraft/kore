import { expect, test } from "vitest";
import {
  envoy,
  renderText,
  tunnelled,
} from "./agent-substrate-egress-support.js";
import {
  admits,
  cleartextChain,
  cleartextDomains,
  dnsCaches,
  grantsOn,
  listedGrants,
  outboundPolicy,
} from "./agent-substrate-egress-grants-support.js";

interface SocketAddress {
  address: string;
  port_value: number;
}

interface GrantRoute {
  route: { cluster?: string };
  typed_per_filter_config?: Record<
    string,
    { "@type": string; disabled?: boolean }
  >;
}

const grantCluster = "egress_grant_0";

async function grantSockets(values: string[]): Promise<SocketAddress[]> {
  const cluster = (await envoy(values)).static_resources.clusters.find(
    ({ name }) => name === grantCluster,
  ) as unknown as
    | {
        type: string;
        load_assignment: {
          endpoints: {
            lb_endpoints: {
              endpoint: { address: { socket_address: SocketAddress } };
            }[];
          }[];
        };
      }
    | undefined;
  expect(cluster?.type).toBe("STATIC");
  return (cluster?.load_assignment.endpoints ?? []).flatMap(
    ({ lb_endpoints }) =>
      lb_endpoints.map(({ endpoint }) => endpoint.address.socket_address),
  );
}

async function grantRoutes(values: string[]): Promise<GrantRoute[]> {
  const chain = await cleartextChain(values);
  const typed = chain!.filters[0]!.typed_config as unknown as {
    route_config: {
      virtual_hosts: { routes: GrantRoute[] }[];
    };
  };
  return typed.route_config.virtual_hosts.map(({ routes }) => routes[0]!);
}

test("dials the fixed address that the environment gives the grant, with no name lookup cluster, and dials the other address when the environment gives that one", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);

  expect(grant!.address).toBe("10.96.0.60");
  expect(await grantSockets(values)).toEqual([
    { address: "10.96.0.60", port_value: 80 },
  ]);
  const clusters = (await envoy(values)).static_resources.clusters;
  expect(
    clusters.filter(
      ({ type }) => type === "STRICT_DNS" || type === "LOGICAL_DNS",
    ),
  ).toEqual([]);
  expect(
    await grantSockets(grantsOn([{ ...grant!, address: "10.96.0.61" }])),
  ).toEqual([{ address: "10.96.0.61", port_value: 80 }]);
});

test("routes the grant host to its fixed address, and switches the dynamic forward proxy off on that route with the FilterConfig of the pinned Envoy", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const [route] = await grantRoutes(values);

  expect(route!.route.cluster).toBe(grantCluster);
  expect(
    route!.typed_per_filter_config?.[
      "envoy.filters.http.dynamic_forward_proxy"
    ],
  ).toEqual({
    "@type": "type.googleapis.com/envoy.config.route.v3.FilterConfig",
    disabled: true,
  });
});

test("gives every DNS cache of the gateway one setting under the name egress_dns_cache, so Envoy sees one cache and no conflict", async () => {
  const [grant] = await listedGrants();
  const caches = dnsCaches(await envoy(grantsOn([grant!])));

  expect(caches.length).toBeGreaterThan(1);
  for (const cache of caches) {
    expect(cache.name).toBe("egress_dns_cache");
    expect(cache).toEqual(caches[0]);
  }
});

test("refuses the Service port of the grant host at the network policy, which names the pod port", async () => {
  const [grant] = await listedGrants();
  const egress = await outboundPolicy(grantsOn([grant!]));

  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(false);
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
      port: 9090,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("admits the grant receiver only by its label on its pod port, not the other pods of its namespace", async () => {
  const [grant] = await listedGrants();
  const egress = await outboundPolicy(grantsOn([grant!]));

  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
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
      labels: { app: "recording-api" },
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
      labels: { app: "recording-api" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(true);
});

test("refuses another host on port 80 when the flag is on", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const domains = await cleartextDomains(values);

  expect(domains).toEqual([grant!.host, `${grant!.host}:80`]);
  expect(domains).not.toContain(
    "recording-api-other.kore-credential-provider.svc",
  );
  expect(JSON.stringify(await tunnelled(values))).not.toContain(
    "recording-api-other.kore-credential-provider.svc",
  );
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

  expect(grant!.host).toBe("recording-api.kore-credential-provider.svc");
  expect(grant!.port).toBe(80);
  expect(ranges("egress_dns_cache")).toContain("10.0.0.0/8");
  expect(ranges("egress_dns_cache")).toContain("127.0.0.0/8");
});

test("refuses a service CIDR whose octet is above 255, and names egress.serviceCidr in the form 10.96.0.0/12", async () => {
  const [grant] = await listedGrants();

  await expect(
    renderText([
      ...grantsOn([grant!]),
      "--set",
      "egress.serviceCidr=10.96.999.999/12",
    ]),
  ).rejects.toThrow(
    'egress.serviceCidr is "10.96.999.999/12". Write the service CIDR of the environment in the form 10.96.0.0/12, because each grant address must lie inside it.',
  );
});
