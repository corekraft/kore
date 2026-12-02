import type { FlowLimits, GroupFigure, WipGroups } from "../flow/index.js";

const figure = (value: number): string => String(Math.round(value * 100) / 100);

const verdict = (binds: boolean): string =>
  binds ? "binds" : "below the limit";

function basisOf({ proofCapacity }: FlowLimits): string {
  const { perWeek, proofsInWindow } = proofCapacity;
  return perWeek === null
    ? "the provisional limit: no counted proof in the 14 days to as-of"
    : `1.5 times the weekly proof capacity of ${figure(perWeek)} (${proofsInWindow} counted proofs in 14 days)`;
}

const groupLine = (row: GroupFigure): string =>
  `Open pull requests, ${row.group}${row.basis === "lane" ? " (no product label)" : ""}: ${row.open} of ${row.limit}, ${verdict(row.binds)}`;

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
