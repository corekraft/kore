import { VPS_ENVIRONMENT } from "../flag/index.js";
import type { Capability } from "../kb/index.js";
import type { FlagFacts, ItemFacts } from "./evidence.js";

export interface ClosingPullRequest {
  number: number;
  merged: boolean;
}

export interface IssueRecord {
  closed: boolean;
  completed: boolean;
  labels: readonly string[];
  pullRequests: readonly ClosingPullRequest[];
}

export interface EvidenceSource {
  issues(numbers: readonly number[]): Promise<ReadonlyMap<number, IssueRecord>>;
  declaredFlags(): Promise<ReadonlySet<string>>;
  activations(): Promise<ReadonlySet<string>>;
  liveRun(flag: string): Promise<boolean>;
}

export interface GatheredFacts {
  items: ReadonlyMap<number, ItemFacts>;
  flags: ReadonlyMap<string, FlagFacts>;
}

function itemFactsOf(number: number, issue: IssueRecord): ItemFacts {
  const shippedByMerge =
    issue.closed &&
    issue.completed &&
    issue.pullRequests.some((pullRequest) => pullRequest.merged);
  return {
    number,
    labels: [...issue.labels],
    closed: issue.closed,
    shippedByMerge,
  };
}

function flagNamesOf(capabilities: readonly Capability[]): string[] {
  const names = new Set<string>();
  for (const capability of capabilities) {
    if (capability.flag.kind === "flag") {
      names.add(capability.flag.name);
    }
  }
  return [...names];
}

export async function gatherFacts(
  capabilities: readonly Capability[],
  source: EvidenceSource,
): Promise<GatheredFacts> {
  const items = new Map<number, ItemFacts>();
  const numbers = [...new Set(capabilities.flatMap((item) => item.items))];
  for (const [number, issue] of await source.issues(numbers)) {
    items.set(number, itemFactsOf(number, issue));
  }
  const flags = new Map<string, FlagFacts>();
  const names = flagNamesOf(capabilities);
  if (names.length > 0) {
    const declared = await source.declaredFlags();
    const activated = await source.activations();
    for (const name of names) {
      flags.set(name, {
        declared: declared.has(name),
        liveRun: await source.liveRun(name),
        activated: activated.has(`${name}@${VPS_ENVIRONMENT}`),
      });
    }
  }
  return { items, flags };
}
