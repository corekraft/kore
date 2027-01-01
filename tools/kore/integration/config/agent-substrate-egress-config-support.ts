import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { grantsOff, root } from "./agent-substrate-egress-grants-support.js";
import {
  containers,
  type Envoy,
  type FilterChain,
  type Listener,
  type TypedFilter,
} from "./agent-substrate-egress-support.js";

const nodeAddress = "203.0.113.7";

export const extProc = "envoy.filters.http.ext_proc";
export const grantCluster = "egress_grant_0";
export const cleartextChain = "egress_cleartext";
export const cleartextEntry = "cleartext";
export const probeFiles = {
  serverCertificate: "/etc/envoy/probe-gateway.crt",
  serverKey: "/etc/envoy/probe-gateway.key",
  clientCa: "/etc/envoy/probe-ca.crt",
};

export interface VirtualHost {
  name: string;
  routes: { match: { dynamic_metadata?: unknown } }[];
}

export interface Matcher {
  matcher_tree: { exact_match_map: { map: Record<string, unknown> } };
}

export interface Verdict {
  action: { name: string };
}

export interface PassthroughMatcher {
  matcher: {
    matcher_tree: { exact_match_map: { map: Record<string, Verdict> } };
    on_no_match: Verdict;
  };
}

export interface Header {
  name: string;
  string_match?: { suffix?: string };
}

export interface Route {
  match: { headers?: Header[] };
}

export interface StateEntry {
  format_string?: { text_format_source?: { inline_string?: string } };
}

export interface ConnectionManager {
  route_config: { virtual_hosts: { routes: Route[] }[] };
  http_filters: { typed_config: { on_request_headers?: StateEntry[] } }[];
}

export type Undo = () => void;

export function withNodeAddress(config: string): string {
  return config.replaceAll("$(NODE_IP)", nodeAddress);
}

export async function envoyImage(): Promise<string> {
  const envoy = (await containers(grantsOff)).find(
    ({ name }) => name === "envoy",
  );
  return envoy!.image;
}

export async function pinnedImage(name: string): Promise<string> {
  const { images } = parse(
    await readFile(join(root, "infra/catalog/versions.yaml"), "utf8"),
  ) as { images: Record<string, string> };
  return images[name]!;
}

export function listenerOf(envoy: Envoy, listener: string): Listener {
  return envoy.static_resources.listeners.find(
    ({ name }) => name === listener,
  )!;
}

export function chainOf(
  envoy: Envoy,
  listener: string,
  chain: string,
): FilterChain {
  return listenerOf(envoy, listener).filter_chains.find(
    ({ name }) => name === chain,
  )!;
}

export function managerOf(chain: FilterChain): ConnectionManager {
  return chain.filters[0]!.typed_config as unknown as ConnectionManager;
}

export function routesOf(chain: FilterChain): Route[] {
  return managerOf(chain).route_config.virtual_hosts.flatMap(
    ({ routes }) => routes,
  );
}

export function stateEntriesOf(chain: FilterChain): StateEntry[] {
  return managerOf(chain).http_filters.flatMap(
    ({ typed_config }) => typed_config.on_request_headers ?? [],
  );
}

export function isPort80Route({ match }: Route): boolean {
  return (
    match.headers?.some(
      ({ name, string_match }) =>
        name === ":authority" && string_match?.suffix === ":80",
    ) ?? false
  );
}

export function isDialedPortEntry({ format_string }: StateEntry): boolean {
  return (
    format_string?.text_format_source?.inline_string ===
    "%DYNAMIC_METADATA(dev.ate.egress:dialed_port)%"
  );
}

function withoutPort80AndDialedPort(chain: FilterChain): FilterChain {
  const copy = structuredClone(chain);
  const manager = managerOf(copy);
  for (const host of manager.route_config.virtual_hosts) {
    host.routes = host.routes.filter((route) => !isPort80Route(route));
  }
  for (const filter of manager.http_filters) {
    if (filter.typed_config.on_request_headers) {
      filter.typed_config.on_request_headers =
        filter.typed_config.on_request_headers.filter(
          (entry) => !isDialedPortEntry(entry),
        );
    }
  }
  return copy;
}

export function entriesOf(matcher: Matcher): Record<string, unknown> {
  return matcher.matcher_tree.exact_match_map.map;
}

export function actionNames(map: Record<string, Verdict>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(map).map(([host, { action }]) => [host, action.name]),
  );
}

function withCleartextRefused(matcher: Matcher): Matcher {
  const copy = structuredClone(matcher);
  copy.matcher_tree.exact_match_map.map[cleartextEntry] = {
    action: {
      name: "refused_not_tls",
      typed_config: {
        "@type": "type.googleapis.com/google.protobuf.StringValue",
        value: "refused_not_tls",
      },
    },
  };
  return copy;
}

export function withoutGrantAdditions(envoy: Envoy): Envoy {
  const copy = structuredClone(envoy);
  copy.static_resources.clusters = copy.static_resources.clusters.filter(
    ({ name }) => name !== grantCluster,
  );
  const mitm = listenerOf(copy, "mitm_listener");
  mitm.filter_chains = mitm.filter_chains.filter(
    ({ name }) => name !== cleartextChain,
  );
  mitm.filter_chain_matcher = withCleartextRefused(
    mitm.filter_chain_matcher as Matcher,
  );
  const egress = listenerOf(copy, "egress");
  egress.filter_chains = egress.filter_chains.map((chain) =>
    chain.name === "egress" ? withoutPort80AndDialedPort(chain) : chain,
  );
  return copy;
}

export function clusterNames(envoy: Envoy): string[] {
  return envoy.static_resources.clusters.map(({ name }) => name);
}

export function grantRoutes(envoy: Envoy): VirtualHost[] {
  const { route_config } = chainOf(envoy, "mitm_listener", "egress_cleartext")
    .filters[0]!.typed_config as unknown as {
    route_config: { virtual_hosts: VirtualHost[] };
  };
  return route_config.virtual_hosts.filter(({ name }) =>
    name.startsWith("grant-"),
  );
}

function httpFilterLists(node: unknown): TypedFilter[][] {
  if (typeof node !== "object" || node === null) {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) => [
    ...(key === "http_filters" && Array.isArray(value)
      ? [value as TypedFilter[]]
      : []),
    ...httpFilterLists(value),
  ]);
}

function cutExtProc(envoy: Envoy): Undo[] {
  return httpFilterLists(envoy).flatMap((filters) =>
    filters
      .flatMap((filter, index) => (filter.name === extProc ? [index] : []))
      .reverse()
      .map((index) => {
        const [removed] = filters.splice(index, 1);
        return () => {
          filters.splice(index, 0, removed!);
        };
      }),
  );
}

function cutGrantMetadata(envoy: Envoy): Undo[] {
  return grantRoutes(envoy).map(({ routes: [route] }) => {
    const { match } = route!;
    const metadata = match.dynamic_metadata;
    delete match.dynamic_metadata;
    return () => {
      match.dynamic_metadata = metadata;
    };
  });
}

function cutSockets(envoy: Envoy): Undo[] {
  const { typed_config } = chainOf(envoy, "egress", "egress")
    .transport_socket as {
    typed_config: { common_tls_context: Record<string, unknown> };
  };
  const context = typed_config.common_tls_context;
  const { tls_certificate_sds_secret_configs: serving } = context;
  const { validation_context_sds_secret_config: validation } = context;
  delete context.tls_certificate_sds_secret_configs;
  delete context.validation_context_sds_secret_config;
  context.tls_certificates = [
    {
      certificate_chain: { filename: probeFiles.serverCertificate },
      private_key: { filename: probeFiles.serverKey },
    },
  ];
  context.validation_context = {
    trusted_ca: { filename: probeFiles.clientCa },
  };
  return [
    () => {
      delete context.tls_certificates;
      delete context.validation_context;
      Object.assign(context, {
        tls_certificate_sds_secret_configs: serving,
        validation_context_sds_secret_config: validation,
      });
    },
  ];
}

export function cutProbe(envoy: Envoy): Undo[] {
  return [
    ...cutExtProc(envoy),
    ...cutGrantMetadata(envoy),
    ...cutSockets(envoy),
  ];
}

export function cutConfig(rendered: string): string {
  const envoy = parse(rendered) as Envoy;
  cutProbe(envoy);
  return JSON.stringify(envoy);
}

export function putBack(undos: Undo[]): void {
  for (const undo of [...undos].reverse()) {
    undo();
  }
}
