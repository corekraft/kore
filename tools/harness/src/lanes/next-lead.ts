export const LEAD_LOAD_LIMIT = 8;

export const FACTORY_LANE = "product-factory";

export const leadTerminalOf = (lane: string): string => `lane-${lane}`;

export const spaceOf = (lane: string): string =>
  `~/lanes/spaces/${leadTerminalOf(lane)}`;

export interface LeadInput {
  readonly lanes: readonly string[];
  readonly top?: string;
  readonly leads: ReadonlySet<string>;
  readonly spaces: ReadonlySet<string>;
  readonly load: number;
  readonly topics: ReadonlyMap<string, number>;
  readonly productLeads: ReadonlySet<string>;
}

export type LeadStart =
  | { readonly next: "none"; readonly reason: string }
  | { readonly next: "wait"; readonly lane: string; readonly load: number }
  | { readonly next: "space"; readonly lane: string; readonly space: string }
  | { readonly next: "start"; readonly lane: string; readonly space: string };

export interface LeadProposal {
  readonly start: LeadStart;
  readonly stop: readonly string[];
  readonly stopLeads: readonly string[];
}

function firstOrder(
  lanes: readonly string[],
  top: string | undefined,
): string[] {
  const isFirst = (lane: string) => lane === top || lane === FACTORY_LANE;
  return [...lanes.filter(isFirst), ...lanes.filter((lane) => !isFirst(lane))];
}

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
