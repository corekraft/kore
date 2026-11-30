// `lanes sync`'s next-lead proposal (plan 18 Step 6, #2234): which product lead the coordinator starts
// next, and which running topic lanes to stop. Pure: the caller reads GitHub, hc, the host's load, the
// saved spaces and the ranking, and passes them in, so nothing here reads or starts anything. It names
// at most one start per pass, in computed-priority order; the coordinator acts on it.

/** A 1-minute load at or above this pauses starts (a wait); it is not a standing governor (plan 18 Step 6). */
export const LEAD_LOAD_LIMIT = 8;

/** The factory product's lane: with the top product's lane, it goes first (plan 18 Step 6). */
export const FACTORY_LANE = "product-factory";

/** A lane's lead is the live hc terminal named for it, as `~/lanes/relaunch.sh` names it. */
export const leadTerminalOf = (lane: string): string => `lane-${lane}`;

/** Where a lane's Herdr space id is saved, as `~/lanes/relaunch.sh` reads it (under the home directory). */
export const spaceOf = (lane: string): string =>
  `~/lanes/spaces/${leadTerminalOf(lane)}`;

export interface LeadInput {
  /** The product lanes with ready work, in computed-priority order: lanes-ready's first item of each lane, ranked. */
  readonly lanes: readonly string[];
  /** The top cross-domain product's lane, when the repository ranks one. */
  readonly top?: string;
  /** The lanes with a live lead terminal. */
  readonly leads: ReadonlySet<string>;
  /** The lanes with a saved Herdr space. */
  readonly spaces: ReadonlySet<string>;
  /** The host's 1-minute load; infinite when the host reports none, so the check fails closed. */
  readonly load: number;
  /** Each running topic lane (plan18-*) with the count of its open items no product has picked up. */
  readonly topics: ReadonlyMap<string, number>;
  /** The product lanes with a live lead terminal, with or without ready work: a led product with none ready is named to stop. */
  readonly productLeads: ReadonlySet<string>;
}

/** What the next start is: one product lane, or why none is proposed this pass. */
export type LeadStart =
  | { readonly next: "none"; readonly reason: string }
  | { readonly next: "wait"; readonly lane: string; readonly load: number }
  | { readonly next: "space"; readonly lane: string; readonly space: string }
  | { readonly next: "start"; readonly lane: string; readonly space: string };

export interface LeadProposal {
  readonly start: LeadStart;
  /** The running topic lanes to stop: every item they held is labelled for a product and picked up. */
  readonly stop: readonly string[];
  /** The running product leads to stop: their product has no ready work left (plan 18 Step 6, #2352). */
  readonly stopLeads: readonly string[];
}

/** The top product's lane and the factory first, then the rest in the order given. */
function firstOrder(
  lanes: readonly string[],
  top: string | undefined,
): string[] {
  const isFirst = (lane: string) => lane === top || lane === FACTORY_LANE;
  return [...lanes.filter(isFirst), ...lanes.filter((lane) => !isFirst(lane))];
}

/** The one start this pass names, or the reason it names none: no ready product without a lead, load, or a space. */
function startOf(input: LeadInput): LeadStart {
  const free = input.lanes.filter((lane) => !input.leads.has(lane));
  if (input.lanes.length === 0) {
    return { next: "none", reason: "no product has ready work" };
  }
  if (free.length === 0) {
    return {
      next: "none",
      reason: "every product with ready work has a lead",
    };
  }
  const [lane] = firstOrder(free, input.top);
  if (lane === undefined) {
    return { next: "none", reason: "no product has ready work" };
  }
  if (!(input.load < LEAD_LOAD_LIMIT)) {
    return { next: "wait", lane, load: input.load };
  }
  const space = spaceOf(lane);
  return input.spaces.has(lane)
    ? { next: "start", lane, space }
    : { next: "space", lane, space };
}

/** The proposal for one pass: at most one product lead to start, the topic lanes to stop, and the product leads to stop, sorted. */
export function proposeLead(input: LeadInput): LeadProposal {
  const stop = [...input.topics]
    .filter(([, unpicked]) => unpicked === 0)
    .map(([topic]) => topic)
    .sort((a, b) => a.localeCompare(b));
  const ready = new Set(input.lanes);
  const stopLeads = [...input.productLeads]
    .filter((lane) => !ready.has(lane))
    .sort((a, b) => a.localeCompare(b));
  return { start: startOf(input), stop, stopLeads };
}
