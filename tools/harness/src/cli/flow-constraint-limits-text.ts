// The WIP lines of `flow constraint`: each stage's work in progress against its flow limit, and whether it binds. Pure: it formats the limits the flow domain returns, and reads nothing.
import type { FlowLimits } from "../flow/index.js";

/** A figure as printed: at most two decimals, so 2.25 prints as 2.25 and 1.5 as 1.5. */
const figure = (value: number): string => String(Math.round(value * 100) / 100);

/** A figure at or above its limit binds; below it does not. */
const verdict = (binds: boolean): string =>
  binds ? "binds" : "below the limit";

/** What the dark limit rests on: the provisional figure before any counted proof, else the measured capacity. */
function basisOf({ proofCapacity }: FlowLimits): string {
  const { perWeek, proofsInWindow } = proofCapacity;
  return perWeek === null
    ? "the provisional limit: no counted proof in the 14 days to as-of"
    : `1.5 times the weekly proof capacity of ${figure(perWeek)} (${proofsInWindow} counted proofs in 14 days)`;
}

/** The WIP lines: a heading, one line per lane with an open pull request, approved but unlanded, then dark unproven flags. */
export function limitLines(limits: FlowLimits): string[] {
  const lanes =
    limits.lanes.length === 0
      ? ["Open pull requests per lane: none open against a plan18-* issue"]
      : limits.lanes.map(
          (lane) =>
            `Open pull requests, ${lane.lane}: ${lane.open} of ${lane.limit}, ${verdict(lane.binds)}`,
        );
  const approved = limits.approvedUnlanded;
  const dark = limits.darkUnprovenFlags;
  return [
    "WIP against the flow limits:",
    ...lanes,
    `Approved but unlanded pull requests: ${approved.count} of ${figure(approved.limit)}, ${verdict(approved.binds)}`,
    `Dark unproven flags: ${dark.count} of ${figure(dark.limit)}, ${verdict(dark.binds)}; the limit is ${basisOf(limits)}`,
  ];
}
