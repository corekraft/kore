import {
  featureEnabled,
  serviceListenerSetsFlag,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  claimListenerLinks,
  type ChainRepository,
} from "./hostname-chain-links.js";

export type ChainLinkName = "claim" | "listener-set" | "certificate" | "dns";

export interface ChainLinkFact {
  state: "ready" | "broken" | "not-read";
  detail: string;
}

export interface ChainLink extends ChainLinkFact {
  link: ChainLinkName;
}

export interface ChainLinkReaders {
  certificate(hostname: string): Promise<ChainLinkFact>;
  dns(hostname: string): Promise<ChainLinkFact>;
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
    const certificate = await readers.certificate(entry.host);
    const dns = await readers.dns(entry.host);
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
