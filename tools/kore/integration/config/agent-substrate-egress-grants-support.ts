import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import {
  object,
  tunnelled,
  type Manifest,
} from "./agent-substrate-egress-support.js";

export const root = await findRoot();
export const grantList =
  "apps/agent-runtime/src/main/resources/sandbox-grants.yaml";
export const component = "kore-agent-substrate";
export const grantsOff = [
  "--set",
  "features.agent-runtime-grants=false",
  "--set-json",
  "egress.grants=[]",
];

export interface ListedGrant {
  grant: string;
  host: string;
  port: number;
  header: string;
}

export interface DnsCache {
  name: string;
  resolved_address_filter: {
    ranges: { address_prefix: string; prefix_len: number }[];
  };
}

interface Selector {
  matchLabels?: Record<string, string>;
}

interface Peer {
  namespaceSelector?: Selector;
  podSelector?: Selector;
  ipBlock?: { cidr: string; except?: string[] };
}

export interface EgressRule {
  to?: Peer[];
  ports?: { protocol?: string; port?: number | string }[];
}

type Policy = Omit<Manifest, "spec"> & {
  spec?: Omit<NonNullable<Manifest["spec"]>, "egress"> & {
    egress?: EgressRule[];
  };
};

export const stringValue = (value: string) => ({
  action: {
    name: value,
    typed_config: {
      "@type": "type.googleapis.com/google.protobuf.StringValue",
      value,
    },
  },
});

export async function listedGrants(): Promise<ListedGrant[]> {
  const document = parse(await readFile(join(root, grantList), "utf8")) as {
    grants: Record<string, { host: string; port: number; header: string }>;
  };
  return Object.entries(document.grants).map(([grant, entry]) => ({
    grant,
    ...entry,
  }));
}

export function grantsOn(grants: ListedGrant[]): string[] {
  return [
    "--set",
    "features.agent-runtime-grants=true",
    "--set-json",
    `egress.grants=${JSON.stringify(grants.map(({ host, port }) => ({ host, port })))}`,
  ];
}

export async function outboundPolicy(values: string[]): Promise<EgressRule[]> {
  const policy = (await object(
    "NetworkPolicy/atenet-egress-outbound",
    values,
  )) as unknown as Policy;
  return policy.spec!.egress!;
}

export async function cleartextChain(values: string[]) {
  return (await tunnelled(values)).filter_chains.find(
    ({ name }) => name === "egress_cleartext",
  );
}

export async function cleartextDomains(values: string[]): Promise<string[]> {
  const chain = await cleartextChain(values);
  const typed = chain!.filters[0]!.typed_config as {
    route_config?: { virtual_hosts?: { domains?: string[] }[] };
  };
  return typed.route_config!.virtual_hosts![0]!.domains!;
}

export function dnsCaches(config: unknown): DnsCache[] {
  const found: DnsCache[] = [];
  JSON.stringify(config, (key, value) => {
    if (key === "dns_cache_config") {
      found.push(value as DnsCache);
    }
    return value as unknown;
  });
  return found;
}

function matchesSelector(
  selector: Selector | undefined,
  labels: Record<string, string>,
): boolean {
  return Object.entries(selector?.matchLabels ?? {}).every(
    ([key, value]) => labels[key] === value,
  );
}

export function admits(
  egress: EgressRule[],
  destination: {
    namespace: string;
    labels: Record<string, string>;
    port: number;
  },
): boolean {
  return egress.some((rule) => {
    const peer = (rule.to ?? [{}]).some((candidate) => {
      if (candidate.ipBlock !== undefined) {
        return false;
      }
      const namespace = candidate.namespaceSelector
        ? matchesSelector(candidate.namespaceSelector, {
            "kubernetes.io/metadata.name": destination.namespace,
          })
        : false;
      const pod = candidate.podSelector
        ? matchesSelector(candidate.podSelector, destination.labels)
        : true;
      return namespace && pod;
    });
    const port = (rule.ports ?? []).some(
      ({ protocol, port: named }) =>
        (!protocol || protocol === "TCP") && Number(named) === destination.port,
    );
    return peer && port;
  });
}
