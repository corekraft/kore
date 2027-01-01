import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";
import {
  object,
  tunnelled,
  type Manifest,
} from "./agent-substrate-egress-support.js";

export const root = await findRoot();
export const gatewayPortToken = "__GATEWAY_PORT__";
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
  podPort: number;
  address: string;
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

export const localServiceCidr = "10.96.0.0/12";

export async function listedGrants(): Promise<ListedGrant[]> {
  const document = parse(await readFile(join(root, grantList), "utf8")) as {
    grants: Record<
      string,
      { host: string; port: number; podPort: number; header: string }
    >;
  };
  const { environment } = await loadRepository("local", root);
  return Object.entries(document.grants).map(([grant, entry]) => ({
    grant,
    ...entry,
    address: environment.sandboxGrantAddresses![grant]!,
  }));
}

export function replaceGatewayPort(text: string, port: unknown): string {
  if (typeof port !== "number" || !Number.isInteger(port) || port <= 0) {
    throw new Error(
      `gateway port is missing or not a number: ${String(port)}. Set gateways.internal.port in the local overlay to a whole-number port and rerun.`,
    );
  }
  const occurrence = String(port);
  if (!text.includes(occurrence)) {
    throw new Error(
      `the rendered text holds no gateway port ${port}. The golden file must hold the ${gatewayPortToken} token; check that the render and the golden file both name the gateway port.`,
    );
  }
  return text.replaceAll(occurrence, gatewayPortToken);
}

export function grantsOn(grants: ListedGrant[]): string[] {
  return [
    "--set",
    "features.agent-runtime-grants=true",
    "--set-json",
    `egress.grants=${JSON.stringify(
      grants.map(({ host, port, podPort, address }) => ({
        host,
        port,
        podPort,
        address,
      })),
    )}`,
    "--set",
    `egress.serviceCidr=${localServiceCidr}`,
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

function addressNumber(value: string): number | undefined {
  const parts = value.split(".");
  if (parts.length !== 4) {
    return undefined;
  }
  let result = 0;
  for (const part of parts) {
    if (!/^[0-9]{1,3}$/.test(part)) {
      return undefined;
    }
    const octet = Number(part);
    if (octet > 255) {
      return undefined;
    }
    result = result * 256 + octet;
  }
  return result;
}

function inRange(address: string, range: string): boolean {
  const [base, lengthText] = range.split("/");
  if (base === undefined) {
    return false;
  }
  const length = lengthText === undefined ? 32 : Number(lengthText);
  const ip = addressNumber(address);
  const network = addressNumber(base);
  if (
    ip === undefined ||
    network === undefined ||
    !Number.isInteger(length) ||
    length < 0 ||
    length > 32
  ) {
    return false;
  }
  if (length === 0) {
    return true;
  }
  const mask = (0xffffffff << (32 - length)) >>> 0;
  return (ip & mask) >>> 0 === (network & mask) >>> 0;
}

export function admits(
  egress: EgressRule[],
  destination: {
    namespace: string;
    labels: Record<string, string>;
    port: number;
    address?: string;
  },
): boolean {
  return egress.some((rule) => {
    const peer = (rule.to ?? [{}]).some((candidate) => {
      if (candidate.ipBlock !== undefined) {
        const address = destination.address;
        if (address === undefined) {
          return false;
        }
        return (
          inRange(address, candidate.ipBlock.cidr) &&
          !(candidate.ipBlock.except ?? []).some((range) =>
            inRange(address, range),
          )
        );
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
