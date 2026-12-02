import type { FlowLimits } from "../flow/index.js";

export type Position = "under" | "at" | "over";

export interface LimitRow {
  name: string;
  count: number;
  limit: number;
  position: Position;
  basis?: string;
}

export interface FlowLimitReport {
  rows: LimitRow[];
  laneCount: number;
  atLimit: boolean;
}

export type LimitMode = "audit" | "enforce";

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

const figure = (value: number): string => String(Math.round(value * 100) / 100);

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

function basisOf({ proofCapacity, provisional }: FlowLimits): string {
  if (provisional || proofCapacity.perWeek === null) {
    return "the limit is provisional (no counted proof in the 14 days to as-of)";
  }
  return `the limit is 1.5 times the weekly proof capacity of ${figure(proofCapacity.perWeek)} (${proofCapacity.proofsInWindow} counted proofs in 14 days)`;
}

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

function lineOf(candidate: LimitRow): string {
  const basis = candidate.basis === undefined ? "" : `; ${candidate.basis}`;
  return `${candidate.name}: ${candidate.count} of ${figure(candidate.limit)}, ${POSITION_TEXT[candidate.position]}${basis}`;
}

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
