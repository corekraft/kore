import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  envoy,
  renderText,
  tunnelled,
} from "./agent-substrate-egress-support.js";
import {
  admits,
  cleartextDomains,
  dnsCaches,
  grantsOn,
  listedGrants,
  outboundPolicy,
  root,
} from "./agent-substrate-egress-grants-support.js";

interface SocketAddress {
  address: string;
  port_value: number;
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

test("refuses the same grant host name at another private address, because the gateway dials only the fixed address", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);

  expect(grant!.address).toBe("10.96.0.60");
  expect(await grantSockets(values)).toEqual([
    { address: "10.96.0.60", port_value: 80 },
  ]);
  expect(dnsCaches(await envoy(values)).map(({ name }) => name)).not.toContain(
    "egress_grant_dns_cache",
  );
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

test.each(["127.0.0.1", "169.254.169.254"])(
  "ends the render with an error for the loopback or link-local address %s of a grant",
  async (address) => {
    const [grant] = await listedGrants();

    await expect(
      renderText(grantsOn([{ ...grant!, address }])),
    ).rejects.toThrow(
      `egress.grants holds address "${address}", which is a loopback or link-local address`,
    );
  },
);

test.each([
  ["a wildcard host", "*.kore-credential-provider.svc"],
  ["an IP address as host", "10.96.0.60"],
])("ends the render with an error for %s in a grant", async (_, host) => {
  const [grant] = await listedGrants();

  await expect(renderText(grantsOn([{ ...grant!, host }]))).rejects.toThrow(
    `egress.grants holds host "${host}"`,
  );
});

test("refuses to load agent-runtime-grants on in prod, because the flag manifest marks it not applicable there", async () => {
  await expect(
    loadRepository("prod", root, {
      features: {
        "agent-runtime-grants": true,
        "agent-runtime-service": false,
      },
    }),
  ).rejects.toThrow(
    "flag agent-runtime-grants is on in the prod overlay but infra/catalog/flags.yaml marks it not applicable to prod (the egress gateway is part of Agent Substrate, which those environments do not run.); keep it off there (ADR 0148)",
  );
});
