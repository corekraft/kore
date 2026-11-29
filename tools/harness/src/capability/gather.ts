// Gathers the facts the capability ladder reads, once each, through an injected source: the forge for items, the tree for declared flags, the ledger for activations, and the idea records for a live run (ADR 0193, ADR 0188, #2281). Only vps evidence can reach proven or live.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { VPS_ENVIRONMENT } from "../flag/index.js";
import type { Capability } from "../kb/index.js";
import type { FlagFacts, ItemFacts } from "./evidence.js";

/** One issue as the forge reports it: whether it is closed and as completed, its labels, and the pull requests that closed it. */
export interface IssueRecord {
  closed: boolean;
  completed: boolean;
  labels: readonly string[];
  pullRequests: readonly number[];
}

/** Where the facts come from. Each call reads; none writes. */
export interface EvidenceSource {
  issue(number: number): Promise<IssueRecord>;
  pullRequestMerged(number: number): Promise<boolean>;
  /** The flags declared in code, by name. */
  declaredFlags(): Promise<ReadonlySet<string>>;
  /** Every `flag.activated` label, such as `kb.health@vps`. */
  activations(): Promise<ReadonlySet<string>>;
  /** Whether a confirmed live run in vps proves the flag. */
  liveRun(flag: string): Promise<boolean>;
}

/** The facts gathered for a set of capabilities, keyed by issue number and by flag name. */
export interface GatheredFacts {
  items: ReadonlyMap<number, ItemFacts>;
  flags: ReadonlyMap<string, FlagFacts>;
}

/** An item shipped by merge: closed as completed by a pull request that merged. */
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

/** The distinct flag names the capabilities guard. */
function flagNamesOf(capabilities: readonly Capability[]): string[] {
  const names = new Set<string>();
  for (const capability of capabilities) {
    if (capability.flag.kind === "flag") {
      names.add(capability.flag.name);
    }
  }
  return [...names];
}

/** The facts the capabilities' evidence reads; each issue and each flag is read once, and a flag: none capability reads no flag. */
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
