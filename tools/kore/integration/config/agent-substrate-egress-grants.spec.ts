import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { loadRepository } from "../../src/config/index.js";
import {
  sandboxEgressHelmArgs,
  sandboxGrantsHelmArgs,
} from "../../src/platform/index.js";
import {
  connect,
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
  root,
  stringValue,
} from "./agent-substrate-egress-grants-support.js";

test("renders the gateway byte for byte as before with agent-runtime-grants off and an empty grant list", async () => {
  expect(await renderText(grantsOff)).toBe(await renderText());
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
      labels: { app: "recording-api" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("admits only the grant host on port 80 and adds its whole outbound policy rule when the flag is on", async () => {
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
  ).toContain("egress_forward_proxy_cleartext");
  expect(await outboundPolicy(values)).toContainEqual({
    to: [
      {
        namespaceSelector: {
          matchLabels: {
            "kubernetes.io/metadata.name": "kore-credential-provider",
          },
        },
        podSelector: { matchLabels: { app: "recording-api" } },
      },
    ],
    ports: [{ protocol: "TCP", port: 80 }],
  });
  expect(
    admits(await outboundPolicy(values), {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
      port: 80,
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
  expect((await envoy(values)).static_resources.clusters.map(({ name }) => name)).toContain(
    "egress_forward_proxy_cleartext",
  );
});

test("refuses the same grant host name when it resolves to another private address", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const egress = await outboundPolicy(values);

  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(true);
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "other" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(false);
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "credential-provider" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(false);
  expect(
    admits(egress, {
      namespace: "ate-system",
      labels: { app: "recording-api" },
      port: 80,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("refuses a different port of the grant host", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([grant!]);
  const egress = await outboundPolicy(values);
  const routes = (
    (await connect(values)) as unknown as {
      route_config: {
        virtual_hosts: {
          routes: { match: { headers?: { string_match?: { suffix?: string } }[] } }[];
        }[];
      };
    }
  ).route_config.virtual_hosts[0]!.routes;
  const suffixes = routes.map(
    ({ match }) => match.headers![0]!.string_match!.suffix,
  );

  expect(suffixes).toEqual([":443", ":80"]);
  expect(suffixes).not.toContain(":8080");
  expect(
    admits(egress, {
      namespace: "kore-credential-provider",
      labels: { app: "recording-api" },
      port: 8080,
      address: "10.42.1.7",
    }),
  ).toBe(false);
});

test("lists both host forms and admits a grant on a port other than 80", async () => {
  const [grant] = await listedGrants();
  const values = grantsOn([{ ...grant!, port: 8080 }]);
  const routes = (
    (await connect(values)) as unknown as {
      route_config: {
        virtual_hosts: {
          routes: { match: { headers?: { string_match?: { suffix?: string } }[] } }[];
        }[];
      };
    }
  ).route_config.virtual_hosts[0]!.routes;
  const suffixes = routes.map(
    ({ match }) => match.headers![0]!.string_match!.suffix,
  );

  expect(await cleartextDomains(values)).toEqual([
    grant!.host,
    `${grant!.host}:8080`,
  ]);
  expect(suffixes).toEqual([":443", ":8080"]);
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

test("lets the grant DNS cache resolve the receiver private address while it still refuses loopback", async () => {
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
  expect(ranges("egress_grant_dns_cache")).toContain("127.0.0.0/8");
  expect(ranges("egress_grant_dns_cache")).not.toContain("10.0.0.0/8");
  expect(ranges("egress_dns_cache")).toContain("10.0.0.0/8");
});

test("platform up passes the grant host and port as its own value and never in egress.hosts when the flag is on", async () => {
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
      header: grant!.header,
    },
  ]);
  expect(sandboxGrantsHelmArgs(repository, component)).toEqual([
    "--set-json",
    `egress.grants=${JSON.stringify([{ host: grant!.host, port: grant!.port }])}`,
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
