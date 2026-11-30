// The capability ladder's report (plan 18, Step 1b): each capability's rung as of a time, its hand-written status checked against that rung, the climbs and falls its items book, and the problems that keep an item off every rung. Pure: the documents, each listed item's GitHub facts, the reverts on main, the reopens of listed issues with the closes the ledger recorded, and each flag's proofs and activations come in as values; nothing is read from GitHub, the ledger, the ADRs or the clock.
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
  ladderFalls,
  type FactsObservation,
  type LadderClimbs,
  type LadderFall,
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

/** An issue reopened after it was closed, as the ledger recorded it. */
export interface Reopen {
  number: number;
  at: Date;
}

/** What the report reads: the capabilities, the facts of every item they list, the reverts on main, the reopens of listed issues and the closes the ledger recorded for them, and each flag's proofs and activations. */
export interface LadderInput {
  capabilities: readonly Capability[];
  /** Every listed item's facts, by its issue or pull request number. */
  items: ReadonlyMap<number, ItemFacts>;
  reverts: readonly Revert[];
  /** Reopens of listed issues; absent when the ledger holds none. */
  reopens?: readonly Reopen[];
  /** The first close the ledger recorded for each listed issue, by number: the close a reopen undoes when the issue is open now. */
  closes?: ReadonlyMap<number, Date>;
  /** The accept date of each accepted ADR, by number; a capability counts only the ADRs it lists in decided-by, and a listed number absent here counts nothing. Absent when the caller reads no ADRs. */
  adrs?: ReadonlyMap<number, Date>;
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
  /** The rungs lost, one per rung, from the same histories as the climbs; reported beside them and never netted against them. */
  falls: LadderFall[];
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

/** A listed item's closes and reopens: each close is a time it was done, each reopen a time it was undone. */
interface Timeline {
  closes: Date[];
  reopens: Date[];
}

/** The timelines of the listed items a reopen touches: the close the ledger recorded, the close GitHub reports, and each reopen. Other items keep their own doneAt. */
function timelinesOf(
  items: readonly LadderItem[],
  reopens: readonly Reopen[],
  closes: ReadonlyMap<number, Date>,
): Map<number, Timeline> {
  const timelines = new Map<number, Timeline>();
  for (const item of items) {
    const reopened = reopens
      .filter((reopen) => reopen.number === item.number)
      .map((reopen) => reopen.at);
    if (reopened.length > 0) {
      const recorded = closes.get(item.number);
      timelines.set(item.number, {
        closes: [recorded, item.doneAt].filter(
          (at): at is Date => at !== undefined,
        ),
        reopens: reopened,
      });
    }
  }
  return timelines;
}

/** The item with its doneAt as of the time: the latest close by then, undone when a reopen at or after it is by then. */
function reopenedAsOf(
  item: LadderItem,
  timeline: Timeline | undefined,
  time: number,
): LadderItem {
  if (timeline === undefined) {
    return item;
  }
  let latest: number | undefined;
  let doneAt: Date | undefined;
  for (const close of timeline.closes) {
    const at = close.getTime();
    if (at <= time && (latest === undefined || at > latest)) {
      latest = at;
      doneAt = close;
    }
  }
  for (const reopen of timeline.reopens) {
    const at = reopen.getTime();
    if (at <= time && (latest === undefined || at >= latest)) {
      latest = at;
      doneAt = undefined;
    }
  }
  return { ...item, doneAt };
}

/** The capability's facts as of the time: each listed item's doneAt as its reopens and closes set it, then as each revert at or before the time undid it. */
function factsAt(
  base: CapabilityFacts,
  reverted: ReadonlyMap<number, Date>,
  timelines: ReadonlyMap<number, Timeline>,
  time: number,
): CapabilityFacts {
  return {
    ...base,
    items: base.items.map((item) =>
      undoneBy(
        reopenedAsOf(item, timelines.get(item.number), time),
        reverted,
        time,
      ),
    ),
  };
}

/** The capability's facts in order: the base facts, then one observation at each revert, reopen and close of a listed item, each with every earlier one in effect. */
function observationsOf(
  base: CapabilityFacts,
  reverted: ReadonlyMap<number, Date>,
  timelines: ReadonlyMap<number, Timeline>,
): FactsObservation[] {
  const times = new Set<number>(
    [...reverted.values()].map((at) => at.getTime()),
  );
  for (const timeline of timelines.values()) {
    for (const at of [...timeline.closes, ...timeline.reopens]) {
      times.add(at.getTime());
    }
  }
  const dates = [...times].sort((a, b) => a - b).map((time) => new Date(time));
  return [EPOCH, ...dates].map((at) => ({
    at,
    facts: factsAt(base, reverted, timelines, at.getTime()),
  }));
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

/** The accept dates of the accepted ADRs a capability lists in decided-by, in the order it lists them (ADR 0193). */
function acceptedAdrsOf(
  capability: Capability,
  adrs: ReadonlyMap<number, Date>,
): Date[] {
  return capability.decidedBy.flatMap((number) => adrs.get(number) ?? []);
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
 * The ladder as of the time: each capability's rung and whether its status disagrees with it, the climbs and falls of every capability's rung history, and the problems. A capability's rung history starts at the facts it held at the starting position; a revert that undoes a listed item drops its rung from the revert on, which is a fall; a reopen of a listed issue drops its rung from the reopen until the issue closes again, which is also a fall.
 */
export function ladderReport(input: LadderInput, asOf: Date): LadderReport {
  const problems: LadderProblem[] = [];
  const capabilities: LadderCapability[] = [];
  const histories: RungHistory[] = [];
  const lives: LiveCapability[] = [];
  for (const capability of input.capabilities) {
    const base: CapabilityFacts = {
      items: itemsOf(capability, input.items, problems),
      acceptedAdrs: acceptedAdrsOf(
        capability,
        input.adrs ?? new Map<number, Date>(),
      ),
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
      timelinesOf(
        base.items,
        input.reopens ?? [],
        input.closes ?? new Map<number, Date>(),
      ),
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
    falls: ladderFalls(histories),
    problems,
    firstLive: firstLiveOf(lives, asOf),
  };
}
