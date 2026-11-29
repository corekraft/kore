// The flow limits `queue lanes-ready` reports (plan 18, Flow limits; #2228): each figure under, at or over its limit, and the unblocking advice once one sits at a limit. Pure: flow's FlowLimits come in, and nothing is read. The limit values are flow's (flow/flow-limits.ts), shared with `flow constraint`, so they are declared once.
import type { FlowLimits } from "../flow/index.js";

/** Where a figure sits against its limit: below it, at it, or past it. */
export type Position = "under" | "at" | "over";

/** One figure held to its limit, as reported. */
export interface LimitRow {
  /** The figure's name, such as "Open pull requests, plan18-graph". */
  name: string;
  count: number;
  limit: number;
  position: Position;
  /** What the dark limit rests on; present on that row only. */
  basis?: string;
}

export interface FlowLimitReport {
  rows: LimitRow[];
  /** How many of the rows are lanes: the first rows, one per lane with an open pull request. */
  laneCount: number;
  /** True when any figure sits at or over its limit: the unblocking advice then shows. */
  atLimit: boolean;
}

export type LimitMode = "audit" | "enforce";

/** The advice a lane at a limit is given: spend the agents on unblocking, not on new work. */
export const UNBLOCKING_ADVICE =
  "At a limit, spend the agents on unblocking: rehearsing proofs, merging main in, reviewing.";

const HEADINGS: Record<LimitMode, string> = {
  audit: "Flow limits (audit: reported, never refused):",
  enforce:
    "Flow limits (enforce: a figure at or over its limit fails the run):",
};

const NO_LANE_LINE =
  "Open pull requests per lane: none open against a plan18-* issue";

const POSITION_TEXT: Record<Position, string> = {
  under: "under the limit",
  at: "at the limit",
  over: "over the limit",
};

/** A figure as printed: at most two decimals, so 2.25 prints as 2.25 and 1.5 as 1.5. */
const figure = (value: number): string => String(Math.round(value * 100) / 100);

/** Over the limit is past it, at the limit is exactly it, and under is below it (a fractional limit cannot be at). */
const positionOf = (count: number, limit: number): Position => {
  if (count > limit) {
    return "over";
  }
  return count === limit ? "at" : "under";
};

const row = (name: string, count: number, limit: number): LimitRow => ({
  name,
  count,
  limit,
  position: positionOf(count, limit),
});

/** The dark limit's basis: the provisional figure before any counted proof, else the measured capacity. */
function basisOf({ proofCapacity, provisional }: FlowLimits): string {
  if (provisional || proofCapacity.perWeek === null) {
    return "the limit is provisional (no counted proof in the 14 days to as-of)";
  }
  return `the limit is 1.5 times the weekly proof capacity of ${figure(proofCapacity.perWeek)} (${proofCapacity.proofsInWindow} counted proofs in 14 days)`;
}

/** Each limit's figure as a row: one per lane with an open pull request, then approved but unlanded, then dark unproven flags. */
export function flowLimitRows(limits: FlowLimits): FlowLimitReport {
  const lanes = limits.lanes.map((lane) =>
    row(`Open pull requests, ${lane.lane}`, lane.open, lane.limit),
  );
  const approved = limits.approvedUnlanded;
  const dark = limits.darkUnprovenFlags;
  const rows: LimitRow[] = [
    ...lanes,
    row("Approved but unlanded pull requests", approved.count, approved.limit),
    {
      ...row("Dark unproven flags", dark.count, dark.limit),
      basis: basisOf(limits),
    },
  ];
  return {
    rows,
    laneCount: lanes.length,
    atLimit: rows.some((candidate) => candidate.position !== "under"),
  };
}

/** One printed line per figure: its count of its limit, and where it sits. */
function lineOf(candidate: LimitRow): string {
  const basis = candidate.basis === undefined ? "" : `; ${candidate.basis}`;
  return `${candidate.name}: ${candidate.count} of ${figure(candidate.limit)}, ${POSITION_TEXT[candidate.position]}${basis}`;
}

/** The limit section: a heading for the mode, the figures, then the advice once when a figure sits at or over its limit. */
export function flowLimitLines(
  report: FlowLimitReport,
  mode: LimitMode = "audit",
): string[] {
  return [
    HEADINGS[mode],
    ...(report.laneCount === 0 ? [NO_LANE_LINE] : []),
    ...report.rows.map(lineOf),
    ...(report.atLimit ? [UNBLOCKING_ADVICE] : []),
  ];
}
