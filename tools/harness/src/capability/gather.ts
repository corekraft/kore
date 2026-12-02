import { VPS_ENVIRONMENT } from "../flag/index.js";
import type { Capability } from "../kb/index.js";
import type { FlagFacts, ItemFacts } from "./evidence.js";

export interface IssueRecord {
  closed: boolean;
  completed: boolean;
  labels: readonly string[];
  pullRequests: readonly number[];
}

export interface EvidenceSource {
  issue(number: number): Promise<IssueRecord>;
  pullRequestMerged(number: number): Promise<boolean>;
  declaredFlags(): Promise<ReadonlySet<string>>;
  activations(): Promise<ReadonlySet<string>>;
  liveRun(flag: string): Promise<boolean>;
}

export interface GatheredFacts {
  items: ReadonlyMap<number, ItemFacts>;
  flags: ReadonlyMap<string, FlagFacts>;
}

async function itemFactsOf(
  number: number,
  source: EvidenceSource,
): Promise<ItemFacts> {
  const issue = await source.issue(number);
  let shippedByMerge = false;
  if (issue.closed && issue.completed) {
    for (const pullRequest of issue.pullRequests) {
      if (await source.pullRequestMerged(pullRequest)) {
        shippedByMerge = true;
        break;
      }
    }
  }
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
  const numbers = new Set(capabilities.flatMap((item) => item.items));
  for (const number of numbers) {
    items.set(number, await itemFactsOf(number, source));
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
