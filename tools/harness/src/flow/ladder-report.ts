// The capability ladder's report (plan 18, Step 1b): each capability's rung as of a time, its hand-written status checked against that rung, the climbs and falls its items book, and the problems that keep an item off every rung. Pure: the documents, each listed item's GitHub facts, the reverts on main and each flag's proofs and activations come in as values; nothing is read from GitHub, the ledger, the ADRs or the clock.
import type { Capability, CapabilityStatus } from "../kb/index.js";
import {
  capabilityRung,
  firstLiveAt,
  type CapabilityFacts,
  type EnvironmentRecord,
  type LadderItem,
} from "./ladder-rungs.js";
import {
  ladderClimbs,
  type FactsObservation,
  type LadderClimbs,
  type RungHistory,
} from "./ladder-climbs.js";
import {
  firstLiveOf,
  type FirstLive,
  type LiveCapability,
} from "./ladder-first-live.js";

/** The role an item plays on the ladder: a decision, a contract, or an implementation (ADR 0192). */
export type LadderRole = LadderItem["role"];

/** One listed item's facts as the caller read them from GitHub. */
export interface ItemFacts {
  /** The role its shape label gives it; undefined when it carries none. */
  role: LadderRole | undefined;
  /** When its issue closed or its pull request merged; undefined while it is open or unmerged. */
  doneAt: Date | undefined;
  /** A pull request's merge commit, which a revert on main names when it undoes the pull request. */
  mergeCommit?: string;
}

/** A commit on main that reverts an earlier commit, and when it landed. */
export interface Revert {
  reverted: string;
  at: Date;
}

/** What the report reads: the capabilities, the facts of every item they list, the reverts on main, and each flag's proofs and activations. */
export interface LadderInput {
  capabilities: readonly Capability[];
  /** Every listed item's facts, by its issue or pull request number. */
  items: ReadonlyMap<number, ItemFacts>;
  reverts: readonly Revert[];
  /** Proofs keyed by flag name: the recorded outcomes and clearances activation would count. */
  proofs: ReadonlyMap<string, EnvironmentRecord[]>;
  /** flag.activated records keyed by flag name. */
  activations: ReadonlyMap<string, EnvironmentRecord[]>;
}

/** One capability as printed: its rung as of the time, and whether its hand-written status disagrees with it. */
export interface LadderCapability {
  id: string;
  domain: string;
  file: string;
  status: CapabilityStatus;
  /** The rung the facts reach as of the time; undefined when none is reached. */
  rung: CapabilityStatus | undefined;
  mismatch: boolean;
  products: string[];
}

/** A listed item that counts toward no rung, and why. */
export interface LadderProblem {
  capability: string;
  item: number;
  message: string;
}

export interface LadderReport {
  capabilities: LadderCapability[];
  climbs: LadderClimbs;
  problems: LadderProblem[];
  /** The time to first live capability of ship-an-app, or the days so far while none is live. */
  firstLive: FirstLive;
}

/** The start of time for a capability's facts: every date a read records comes after it. */
const EPOCH = new Date(0);

/** What a listed item with no role is told: it counts toward no rung. */
const NO_ROLE =
  "has no role: its issue or pull request has no shape:decision, shape:contract or shape:impl label, so it counts toward no rung";

/** The items that count toward a rung: each listed item with a role; the rest become problems. */
function itemsOf(
  capability: Capability,
  items: ReadonlyMap<number, ItemFacts>,
  problems: LadderProblem[],
): LadderItem[] {
  const listed: LadderItem[] = [];
  for (const number of capability.items) {
    const facts = items.get(number);
    if (facts?.role === undefined) {
      problems.push({
        capability: capability.id,
        item: number,
        message: `#${number} ${NO_ROLE}`,
      });
    } else {
      listed.push({ role: facts.role, number, doneAt: facts.doneAt });
    }
  }
  return listed;
}

/** The time each listed item was reverted: the earliest revert that names its merge commit. */
function revertedAt(
  capability: Capability,
  items: ReadonlyMap<number, ItemFacts>,
  reverts: readonly Revert[],
): Map<number, Date> {
  const at = new Map<number, Date>();
  for (const revert of reverts) {
    for (const number of capability.items) {
      if (items.get(number)?.mergeCommit !== revert.reverted) {
        continue;
      }
      const earlier = at.get(number);
      if (earlier === undefined || revert.at.getTime() < earlier.getTime()) {
        at.set(number, revert.at);
      }
    }
  }
  return at;
}

/** The item as it stands once every revert at or before the time has undone it. */
function undoneBy(
  item: LadderItem,
  reverted: ReadonlyMap<number, Date>,
  time: number,
): LadderItem {
  const at = reverted.get(item.number);
  return at !== undefined && at.getTime() <= time
    ? { ...item, doneAt: undefined }
    : item;
}

/** The capability's facts in order: the base facts, then one observation at each revert, each with every earlier revert in effect. */
function observationsOf(
  base: CapabilityFacts,
  reverted: ReadonlyMap<number, Date>,
): FactsObservation[] {
  const times = [
    ...new Set([...reverted.values()].map((at) => at.getTime())),
  ].sort((a, b) => a - b);
  return [
    { at: EPOCH, facts: base },
    ...times.map((time) => ({
      at: new Date(time),
      facts: {
        ...base,
        items: base.items.map((item) => undoneBy(item, reverted, time)),
      },
    })),
  ];
}

/** The facts in effect at the as-of time: the latest observation read at or before it. */
function factsAsOf(
  base: CapabilityFacts,
  observations: readonly FactsObservation[],
  asOf: Date,
): CapabilityFacts {
  let facts = base;
  for (const observation of observations) {
    if (observation.at.getTime() <= asOf.getTime()) {
      facts = observation.facts;
    }
  }
  return facts;
}

/** The records of the capability's flag; a capability with no flag has none, so it never reaches live. */
function recordsOf(
  records: ReadonlyMap<string, EnvironmentRecord[]>,
  capability: Capability,
): EnvironmentRecord[] {
  return capability.flag.kind === "flag"
    ? [...(records.get(capability.flag.name) ?? [])]
    : [];
}

/**
 * The ladder as of the time: each capability's rung and whether its status disagrees with it, the climbs and falls of every capability's rung history, and the problems. A capability's rung history starts at the facts it held at the starting position; a revert that undoes a listed item drops its rung from the revert on, which is a fall.
 */
export function ladderReport(input: LadderInput, asOf: Date): LadderReport {
  const problems: LadderProblem[] = [];
  const capabilities: LadderCapability[] = [];
  const histories: RungHistory[] = [];
  const lives: LiveCapability[] = [];
  for (const capability of input.capabilities) {
    const base: CapabilityFacts = {
      items: itemsOf(capability, input.items, problems),
      acceptedAdrs: [],
      proofs: recordsOf(input.proofs, capability),
      activations: recordsOf(input.activations, capability),
    };
    lives.push({
      id: capability.id,
      products: capability.products,
      liveAt: firstLiveAt(base),
    });
    const observations = observationsOf(
      base,
      revertedAt(capability, input.items, input.reverts),
    );
    const rung = capabilityRung(factsAsOf(base, observations, asOf), asOf);
    capabilities.push({
      id: capability.id,
      domain: capability.domain,
      file: capability.file,
      status: capability.status,
      rung,
      mismatch: rung !== capability.status,
      products: [...capability.products],
    });
    const [product, ...others] = capability.products;
    if (product !== undefined) {
      histories.push({
        capability: capability.id,
        products: [product, ...others],
        observations,
      });
    }
  }
  return {
    capabilities,
    climbs: ladderClimbs(histories),
    problems,
    firstLive: firstLiveOf(lives, asOf),
  };
}
