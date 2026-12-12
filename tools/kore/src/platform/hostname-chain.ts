import {
  featureEnabled,
  serviceListenerSetsFlag,
  type Environment,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export interface ChainRepository {
  environment: Pick<Environment, "features" | "kubeContext">;
}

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

export interface ClaimListenerLink {
  host: string;
  service: string;
  namespace: string;
  listenerLink: ChainLink;
}

interface ItemList<Item> {
  items?: Item[];
}

interface ServiceItem {
  metadata?: { name?: string; namespace?: string };
  spec?: { organization?: string; hostnames?: string[] };
}

interface Condition {
  type?: string;
  status?: string;
  message?: string;
}

interface ListenerSetItem {
  metadata?: { name?: string; namespace?: string };
  spec?: { listeners?: { name?: string; hostname?: string }[] };
  status?: { listeners?: { name?: string; conditions?: Condition[] }[] };
}

interface Claim {
  host: string;
  service: string;
  namespace: string;
}

interface ListenerFact {
  namespace: string;
  listenerSet: string;
  accepted: boolean;
  conflicted: boolean;
  message: string;
}

const conditionOf = (conditions: Condition[] | undefined, type: string) =>
  conditions?.find((candidate) => candidate.type === type);

async function listItems<Item>(
  runner: Pick<Runner, "run">,
  context: string,
  resource: string,
): Promise<Item[]> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "get",
      resource,
      "--all-namespaces",
      "--output",
      "json",
    ],
    { capture: true },
  );
  const list: ItemList<Item> = JSON.parse(stdout);
  return list.items ?? [];
}

function claimsOf(services: ServiceItem[]): Claim[] {
  return services.flatMap((service) =>
    (service.spec?.hostnames ?? []).map((host) => ({
      host,
      service: service.metadata?.name ?? "",
      namespace: service.metadata?.namespace ?? "",
    })),
  );
}

function listenerFacts(
  listenerSets: ListenerSetItem[],
  host: string,
): ListenerFact[] {
  return listenerSets.flatMap((listenerSet) => {
    const namespace = listenerSet.metadata?.namespace ?? "";
    const name = listenerSet.metadata?.name ?? "";
    return (listenerSet.spec?.listeners ?? [])
      .filter((listener) => listener.hostname === host)
      .map((listener) => {
        const status = listenerSet.status?.listeners?.find(
          (candidate) => candidate.name === listener.name,
        );
        const accepted = conditionOf(status?.conditions, "Accepted");
        return {
          namespace,
          listenerSet: name,
          accepted: accepted?.status === "True",
          conflicted:
            conditionOf(status?.conditions, "Conflicted")?.status === "True",
          message: accepted?.message ?? "no Accepted condition yet",
        };
      });
  });
}

function listenerLink(
  claim: Claim,
  facts: ListenerFact[],
): ChainLink {
  const own = facts.find((fact) => fact.namespace === claim.namespace);
  if (!own) {
    return {
      link: "listener-set",
      state: "broken",
      detail: `no ListenerSet serves ${claim.host} in namespace ${claim.namespace}: deliver the service into its suborg namespace so the workload chart renders its ListenerSet`,
    };
  }
  if (own.conflicted) {
    const holder = facts.find(
      (fact) =>
        fact.namespace !== claim.namespace && fact.accepted && !fact.conflicted,
    );
    return {
      link: "listener-set",
      state: "broken",
      detail: holder
        ? `${claim.host} is held by suborg ${holder.namespace}: its ListenerSet won the name, so suborg ${claim.namespace} lost it; choose another name or remove the claim`
        : `${claim.host} lost its conflict in namespace ${claim.namespace}, and no ListenerSet is recorded as holding it`,
    };
  }
  if (!own.accepted) {
    return {
      link: "listener-set",
      state: "broken",
      detail: `ListenerSet ${own.listenerSet} in namespace ${own.namespace} did not accept ${claim.host}: ${own.message}`,
    };
  }
  return {
    link: "listener-set",
    state: "ready",
    detail: `ListenerSet ${own.listenerSet} accepts ${claim.host}`,
  };
}

export async function claimListenerLinks(
  repository: ChainRepository,
  runner: Pick<Runner, "run">,
): Promise<ClaimListenerLink[]> {
  if (!featureEnabled(repository.environment, serviceListenerSetsFlag)) {
    return [];
  }
  const context = repository.environment.kubeContext;
  const claims = claimsOf(
    await listItems<ServiceItem>(runner, context, "services.platform.kore.dev"),
  );
  const listenerSets = await listItems<ListenerSetItem>(
    runner,
    context,
    "listenersets.gateway.networking.k8s.io",
  );
  return claims.map((claim) => ({
    host: claim.host,
    service: claim.service,
    namespace: claim.namespace,
    listenerLink: listenerLink(claim, listenerFacts(listenerSets, claim.host)),
  }));
}

export async function hostnameChainStatus(
  repository: ChainRepository,
  runner: Pick<Runner, "run">,
  readers: ChainLinkReaders = stubChainLinks,
): Promise<HostnameChainRow[]> {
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
