import { createHash } from "node:crypto";
import {
  featureEnabled,
  serviceListenerSetsFlag,
  type Environment,
} from "../config/index.js";
import {
  hostnameDns,
  resolverTarget,
  systemResolverHost,
  type ResolverHost,
} from "../resolver/index.js";
import type { Runner } from "../runtime/index.js";
import { hostnameCertificate } from "./hostname-certificate.js";
import {
  claimListenerLinks,
  type ChainRepository,
} from "./hostname-chain-links.js";
import { errorMessage } from "./probe.js";

export type ChainLinkName = "claim" | "listener-set" | "certificate" | "dns";

export interface ChainLinkFact {
  state: "ready" | "broken" | "not-read";
  detail: string;
}

export interface ChainLink extends ChainLinkFact {
  link: ChainLinkName;
}

export interface ChainClaim {
  host: string;
  service: string;
  namespace: string;
}

export interface ChainLinkReaders {
  certificate(claim: ChainClaim): Promise<ChainLinkFact>;
  dns(claim: ChainClaim): Promise<ChainLinkFact>;
}

export interface HostnameChainRow {
  name: string;
  namespace: string;
  status: "ready" | "degraded";
  detail: string;
  chain: ChainLink[];
}

const stubDetail =
  "is a stub until Names and certificates delivers its read of the chain";

export const stubChainLinks: ChainLinkReaders = {
  certificate: async () => ({
    state: "not-read",
    detail: `Certificate ${stubDetail}`,
  }),
  dns: async () => ({ state: "not-read", detail: `DNS ${stubDetail}` }),
};

function certificateName(claim: ChainClaim): string {
  const digest = createHash("sha256")
    .update(claim.host)
    .digest("hex")
    .slice(0, 8);
  return `${claim.service}-external-${digest}`;
}

export interface ChainTarget {
  kubeContext: string;
  dnsServer(): { address: string; port: number };
}

export function platformChainTarget(environment: Environment): ChainTarget {
  return {
    kubeContext: environment.kubeContext,
    dnsServer: () => {
      const resolved = resolverTarget(environment);
      return { address: resolved.nameserver, port: resolved.port };
    },
  };
}

export function liveChainLinkReaders(
  target: ChainTarget,
  runner: Pick<Runner, "run">,
  host: Pick<ResolverHost, "probe"> = systemResolverHost(),
): ChainLinkReaders {
  return {
    certificate: async (claim) => {
      const name = certificateName(claim);
      try {
        const fact = await hostnameCertificate(
          runner,
          ["--context", target.kubeContext, "--namespace", claim.namespace],
          claim.host,
          name,
        );
        return fact.state === "ready"
          ? { state: "ready", detail: `Certificate ${name} is Ready` }
          : {
              state: "broken",
              detail: `Certificate ${name} is not Ready: ${fact.acmeError}`,
            };
      } catch (error) {
        return {
          state: "broken",
          detail: `Certificate ${name} could not be read: ${errorMessage(error)}`,
        };
      }
    },
    dns: async (claim) => {
      try {
        const server = target.dnsServer();
        const fact = await hostnameDns(host, server, claim.host);
        return fact.state === "answering"
          ? {
              state: "ready",
              detail: `DNS answers ${claim.host} with ${fact.addresses.join(", ")}`,
            }
          : {
              state: "broken",
              detail: `no DNS record answers ${claim.host} on the platform DNS at ${server.address}:${server.port}`,
            };
      } catch (error) {
        return {
          state: "broken",
          detail: `DNS for ${claim.host} could not be read: ${errorMessage(error)}`,
        };
      }
    },
  };
}

export function chainLinkReadersFor(
  repository: ChainRepository,
  target: ChainTarget,
  runner: Pick<Runner, "run">,
  host: Pick<ResolverHost, "probe"> = systemResolverHost(),
): ChainLinkReaders {
  return featureEnabled(repository.environment, serviceListenerSetsFlag)
    ? liveChainLinkReaders(target, runner, host)
    : stubChainLinks;
}

export async function hostnameChainStatus(
  repository: ChainRepository,
  runner: Pick<Runner, "run">,
  readers: ChainLinkReaders = stubChainLinks,
): Promise<HostnameChainRow[]> {
  if (!featureEnabled(repository.environment, serviceListenerSetsFlag)) {
    return [];
  }
  const entries = await claimListenerLinks(repository, runner);
  const rows: HostnameChainRow[] = [];
  for (const entry of entries) {
    const certificate = await readers.certificate(entry);
    const dns = await readers.dns(entry);
    const chain: ChainLink[] = [
      {
        link: "claim",
        state: "ready",
        detail: `claimed by service ${entry.service} in suborg ${entry.namespace}`,
      },
      entry.listenerLink,
      { link: "certificate", ...certificate },
      { link: "dns", ...dns },
    ];
    const broken = chain.find((link) => link.state !== "ready");
    rows.push({
      name: `hostname-chain:${entry.host}`,
      namespace: entry.namespace,
      status: broken ? "degraded" : "ready",
      detail: broken
        ? broken.detail
        : "chain ready: claim, ListenerSet, Certificate and DNS",
      chain,
    });
  }
  return rows;
}
