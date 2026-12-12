import {
  featureEnabled,
  serviceListenerSetsFlag,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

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

const notReadDetail =
  "is a stub until Names and certificates delivers its read of the chain";

export const stubChainLinks: ChainLinkReaders = {
  certificate: async () => ({
    state: "not-read",
    detail: `Certificate ${notReadDetail}`,
  }),
  dns: async () => ({ state: "not-read", detail: `DNS ${notReadDetail}` }),
};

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

const condition = (conditions: Condition[] | undefined, type: string) =>
  conditions?.find((candidate) => candidate.type === type);

async function listItems<Item>(
  runner: Runner,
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
  return (JSON.parse(stdout) as { items?: Item[] }).items ?? [];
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
        const accepted = condition(status?.conditions, "Accepted");
        return {
          namespace,
          listenerSet: name,
          accepted: accepted?.status === "True",
          conflicted: condition(status?.conditions, "Conflicted")?.status === "True",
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
  const missing = `no ListenerSet serves ${claim.host} in namespace ${claim.namespace}: deliver the service into its suborg namespace so the workload chart renders its ListenerSet`;
  if (!own) {
    return { link: "listener-set", state: "broken", detail: missing };
  }
  if (own.conflicted) {
    const holder = facts.find(
      (fact) => fact.namespace !== claim.namespace && fact.accepted && !fact.conflicted,
    );
    const detail = holder
      ? `${claim.host} is held by suborg ${holder.namespace}: its ListenerSet won the name, so suborg ${claim.namespace} lost it; choose another name or remove the claim`
      : `${claim.host} lost its conflict in namespace ${claim.namespace}, and no ListenerSet is recorded as holding it`;
    return { link: "listener-set", state: "broken", detail };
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

function firstBroken(chain: ChainLink[]): ChainLink | undefined {
  return chain.find((link) => link.state !== "ready");
}

export async function hostnameChainStatus(
  repository: Repository,
  runner: Runner,
  readers: ChainLinkReaders = stubChainLinks,
): Promise<HostnameChainRow[]> {
  if (!featureEnabled(repository.environment, serviceListenerSetsFlag)) {
    return [];
  }
  const context = repository.environment.kubeContext ?? "";
  const claims = claimsOf(
    await listItems<ServiceItem>(runner, context, "services.platform.kore.dev"),
  );
  const listenerSets = await listItems<ListenerSetItem>(
    runner,
    context,
    "listenersets.gateway.networking.k8s.io",
  );
  const rows: HostnameChainRow[] = [];
  for (const claim of claims) {
    const certificate = await readers.certificate(claim.host);
    const dns = await readers.dns(claim.host);
    const chain: ChainLink[] = [
      {
        link: "claim",
        state: "ready",
        detail: `claimed by service ${claim.service} in suborg ${claim.namespace}`,
      },
      listenerLink(claim, listenerFacts(listenerSets, claim.host)),
      { link: "certificate", ...certificate },
      { link: "dns", ...dns },
    ];
    const broken = firstBroken(chain);
    rows.push({
      name: `hostname-chain:${claim.host}`,
      namespace: claim.namespace,
      status: broken ? "degraded" : "ready",
      detail: broken
        ? broken.detail
        : "chain ready: claim, ListenerSet, Certificate and DNS",
      chain,
    });
  }
  return rows;
}
