import { expect, test } from "vitest";
import {
  approvedHosts,
  connect,
  envoy,
  hostList,
  rendered,
  tunnelled,
  type Cluster,
  type FilterChain,
} from "./agent-substrate-egress-support.js";

const stringValue = (value: string) => ({
  action: {
    name: value,
    typed_config: {
      "@type": "type.googleapis.com/google.protobuf.StringValue",
      value,
    },
  },
});

function verdicts(passthrough: unknown) {
  return {
    matcher_tree: {
      input: {
        name: "filter_state",
        typed_config: {
          "@type":
            "type.googleapis.com/envoy.extensions.matching.common_inputs.network.v3.FilterStateInput",
          key: "dev.ate.egress.filter_chain",
        },
      },
      exact_match_map: {
        map: {
          passthrough,
          mitm: stringValue("refused_https_rule"),
          cleartext: stringValue("refused_not_tls"),
          denied: stringValue("refused_by_actor_policy"),
        },
      },
    },
    on_no_match: stringValue("refused_no_client_hello"),
  };
}

function listedNames(hosts: string[]) {
  return {
    matcher: {
      matcher_tree: {
        input: {
          name: "server_name",
          typed_config: {
            "@type":
              "type.googleapis.com/envoy.extensions.matching.common_inputs.network.v3.ServerNameInput",
          },
        },
        exact_match_map: {
          map: Object.fromEntries(
            hosts.map((host) => [host, stringValue("egress_passthrough")]),
          ),
        },
      },
      on_no_match: stringValue("refused_host_not_listed"),
    },
  };
}

const refusals = [
  "refused_host_not_listed",
  "refused_https_rule",
  "refused_not_tls",
  "refused_by_actor_policy",
  "refused_no_client_hello",
];

const filterNames = (chain: FilterChain) =>
  chain.filters.map(({ name }) => name);

test("passes a TLS connection on only for a name that the list holds", async () => {
  expect(
    (await tunnelled(hostList(approvedHosts))).filter_chain_matcher,
  ).toEqual(verdicts(listedNames(approvedHosts)));
});

test("refuses mcp-proxy.anthropic.com, which the approved list does not hold, and counts it as a host not listed", async () => {
  const matcher = JSON.stringify(
    (await tunnelled(hostList(approvedHosts))).filter_chain_matcher,
  );
  expect(matcher).not.toContain("mcp-proxy.anthropic.com");
  expect(matcher).toContain("refused_host_not_listed");
});

test("lets nothing out with the default list, which is empty", async () => {
  const listener = await tunnelled();
  expect(listener.filter_chain_matcher).toEqual(
    verdicts(stringValue("refused_host_not_listed")),
  );
  expect(listener.filter_chains.map(({ name }) => name)).toEqual(refusals);
});

test("counts each refusal by its reason, and logs only the time, the actor and the reason", async () => {
  const chains = (
    await tunnelled(hostList(approvedHosts))
  ).filter_chains.filter(({ name }) => name !== "egress_passthrough");
  expect(chains.map(({ name }) => name)).toEqual(refusals);
  for (const chain of chains) {
    expect(filterNames(chain), chain.name).toEqual([
      "envoy.filters.network.tcp_proxy",
    ]);
    const proxy = chain.filters[0]!.typed_config;
    expect(proxy, chain.name).toMatchObject({
      stat_prefix: chain.name,
      cluster: "refused",
    });
    expect(proxy["access_log"], chain.name).toEqual([
      {
        name: "envoy.access_loggers.file",
        typed_config: {
          "@type":
            "type.googleapis.com/envoy.extensions.access_loggers.file.v3.FileAccessLog",
          path: "/dev/stdout",
          log_format: {
            json_format: {
              time: "%START_TIME%",
              actor: "%FILTER_STATE(dev.ate.actor.identity:PLAIN)%",
              reason: chain.name,
            },
          },
        },
      },
    ]);
  }
  const cluster = (await envoy()).static_resources.clusters.find(
    ({ name }) => name === "refused",
  )!;
  expect([cluster.type, cluster.load_assignment!.endpoints]).toEqual([
    "STATIC",
    [],
  ]);
});

test("dials only the name of the TLS hello on port 443, and never the address that the CONNECT names", async () => {
  const { static_resources: resources } = await envoy(hostList(approvedHosts));
  const passthrough = (
    await tunnelled(hostList(approvedHosts))
  ).filter_chains.find(({ name }) => name === "egress_passthrough")!;
  expect(filterNames(passthrough)).toEqual([
    "envoy.filters.network.sni_dynamic_forward_proxy",
    "envoy.filters.network.tcp_proxy",
  ]);
  expect(passthrough.filters[0]!.typed_config["port_value"]).toBe(443);
  expect(passthrough.filters[1]!.typed_config["cluster"]).toBe(
    "egress_forward_proxy_passthrough",
  );
  expect(resources.clusters.map(({ name }: Cluster) => name)).toEqual([
    "envoy_admin",
    "mitm_internal",
    "ext_proc_server",
    "egress_forward_proxy_passthrough",
    "refused",
  ]);
  expect(JSON.stringify(resources)).not.toMatch(
    /envoy\.upstream\.dynamic_(host|port)/,
  );
});

test("opens no TLS traffic of a sandbox", async () => {
  const { listeners, clusters } = (await envoy(hostList(approvedHosts)))
    .static_resources;
  expect(listeners.map(({ name }) => name)).toEqual([
    "egress",
    "mitm_listener",
    "envoy_metrics",
  ]);
  for (const chain of (await tunnelled(hostList(approvedHosts)))
    .filter_chains) {
    expect(chain.transport_socket, chain.name).toBeUndefined();
  }
  expect(JSON.stringify(clusters)).not.toContain("UpstreamTlsContext");
});

test("carries a CONNECT only to port 443", async () => {
  const { route_config: routes } = (await connect()) as {
    route_config: { virtual_hosts: { routes: { match: unknown }[] }[] };
  };
  expect(
    routes.virtual_hosts.flatMap((host) =>
      host.routes.map(({ match }) => match),
    ),
  ).toEqual([
    {
      connect_matcher: {},
      headers: [{ name: ":authority", string_match: { suffix: ":443" } }],
    },
  ]);
});

test("lets nothing through when the policy server does not answer", async () => {
  const filters = (await connect())["http_filters"] as {
    name: string;
    typed_config: { failure_mode_allow?: boolean };
  }[];
  expect(
    filters
      .filter(({ name }) => name === "envoy.filters.http.ext_proc")
      .map(({ typed_config }) => typed_config.failure_mode_allow),
  ).toEqual([false]);
});

test("writes no destination into any access log", async () => {
  const formats: unknown[] = [];
  JSON.stringify(
    (await envoy(hostList(approvedHosts))).static_resources,
    (key, value) => {
      if (key === "log_format") {
        formats.push(value);
      }
      return value as unknown;
    },
  );
  expect(formats.length).toBe(refusals.length + 2);
  const fields = new Set(
    formats.flatMap((format) =>
      JSON.stringify(format)
        .match(/%[^%"]+%/g)!
        .map(String),
    ),
  );
  expect([...fields].sort()).toEqual([
    "%BYTES_RECEIVED%",
    "%BYTES_SENT%",
    "%DOWNSTREAM_PEER_URI_SAN%",
    "%DURATION%",
    "%FILTER_STATE(dev.ate.actor.identity:PLAIN)%",
    "%RESPONSE_CODE%",
    "%RESPONSE_CODE_DETAILS%",
    "%RESPONSE_FLAGS%",
    "%START_TIME%",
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
