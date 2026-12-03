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

export type LadderRole = LadderItem["role"];

export interface ItemFacts {
  role: LadderRole | undefined;
  doneAt: Date | undefined;
  mergeCommit?: string;
}

export interface Revert {
  reverted: string;
  at: Date;
}

export interface Reopen {
  number: number;
  at: Date;
}

export interface LadderInput {
  capabilities: readonly Capability[];
  items: ReadonlyMap<number, ItemFacts>;
  reverts: readonly Revert[];
  reopens?: readonly Reopen[];
  closes?: ReadonlyMap<number, Date>;
  adrs?: ReadonlyMap<number, Date>;
  proofs: ReadonlyMap<string, EnvironmentRecord[]>;
  activations: ReadonlyMap<string, EnvironmentRecord[]>;
}

export interface LadderCapability {
  id: string;
  domain: string;
  file: string;
  status: CapabilityStatus;
  rung: CapabilityStatus | undefined;
  mismatch: boolean;
  products: string[];
}

export interface LadderProblem {
  capability: string;
  item: number;
  message: string;
}

export interface LadderReport {
  capabilities: LadderCapability[];
  climbs: LadderClimbs;
  falls: LadderFall[];
  problems: LadderProblem[];
  firstLive: FirstLive;
}

const EPOCH = new Date(0);

const NO_ROLE =
  "has no role: its issue or pull request has no shape:decision, shape:contract or shape:impl label, so it counts toward no rung";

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

interface Timeline {
  closes: Date[];
  reopens: Date[];
}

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

function acceptedAdrsOf(
  capability: Capability,
  adrs: ReadonlyMap<number, Date>,
): Date[] {
  return capability.decidedBy.flatMap((number) => adrs.get(number) ?? []);
}

function recordsOf(
  records: ReadonlyMap<string, EnvironmentRecord[]>,
  capability: Capability,
): EnvironmentRecord[] {
  return capability.flag.kind === "flag"
    ? [...(records.get(capability.flag.name) ?? [])]
    : [];
}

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
