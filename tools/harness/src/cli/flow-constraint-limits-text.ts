// The WIP lines of `flow constraint`: each product's open pull requests against its flow limit, each shape stage's open pull requests, and whether the limits bind. Pure: it formats the limits and groups the flow domain returns, and reads nothing.
import type { FlowLimits, GroupFigure, WipGroups } from "../flow/index.js";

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

/** One product's line, or a plan18-* lane's where no pull request carries a product label: its open count against its limit. */
const groupLine = (row: GroupFigure): string =>
  `Open pull requests, ${row.group}${row.basis === "lane" ? " (no product label)" : ""}: ${row.open} of ${row.limit}, ${verdict(row.binds)}`;

/** The WIP lines: a heading, one line per product with an open pull request, one line for the shape stages, approved but unlanded, then dark unproven flags. */
export function limitLines(limits: FlowLimits, wip: WipGroups): string[] {
  const products =
    wip.products.length === 0
      ? [
          "Open pull requests per product: none open against a product-* or plan18-* label",
        ]
      : wip.products.map(groupLine);
  const stages = wip.stages
    .map(({ stage, open }) => `${stage} ${open}`)
    .join(", ");
  const approved = limits.approvedUnlanded;
  const dark = limits.darkUnprovenFlags;
  return [
    "WIP against the flow limits:",
    ...products,
    `Open pull requests per shape stage: ${stages}; no shape stage ${wip.unstaged}`,
    `Approved but unlanded pull requests: ${approved.count} of ${figure(approved.limit)}, ${verdict(approved.binds)}`,
    `Dark unproven flags: ${dark.count} of ${figure(dark.limit)}, ${verdict(dark.binds)}; the limit is ${basisOf(limits)}`,
  ];
}
