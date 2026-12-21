import type { BreakEven, FlowReport, ReviewRounds } from "../flow/index.js";
import { changes } from "./flow-lines-writer-cost.js";

const TITLE = "Haiku-Sonnet break-even";

const money = (value: number) => `$${value}`;

const pooled = (side: { tiers: readonly string[] }) => side.tiers.join(" and ");

const medianText = (group: { changes: number; median: number | null }) =>
  group.median === null
    ? "no change"
    : `${money(group.median)} over ${changes(group.changes)}`;

function reworkText(tier: string, rounds: ReviewRounds | undefined): string {
  const rate = rounds?.tiers[tier]?.reworkPerMergedChange ?? null;
  return rate === null
    ? `${tier} rework per merged change not read`
    : `${tier} rework ${rate} per merged change`;
}

function mediansText(
  figures: Extract<BreakEven, { haiku: { noRework: unknown } }>,
): string {
  const { haiku, sonnet } = figures;
  return `medians: ${haiku.tier} with no rework ${medianText(haiku.noRework)}, ${haiku.tier} with one rework round ${medianText(haiku.oneRound)}, ${pooled(sonnet)} ${medianText({ changes: sonnet.mergedChanges, median: sonnet.median })}`;
}

export function breakEvenLine(
  breakEven: BreakEven,
  rounds: ReviewRounds | undefined,
): string {
  if (breakEven.status === "insufficient prices") {
    return `${TITLE} not read: no price for ${breakEven.models.join(", ")}`;
  }
  const { haiku, sonnet } = breakEven;
  const rework = reworkText(haiku.tier, rounds);
  if (breakEven.status === "insufficient merged changes") {
    return `${TITLE} not read: insufficient merged changes, ${haiku.tier} ${changes(haiku.mergedChanges)}, ${pooled(sonnet)} ${changes(sonnet.mergedChanges)}, ${breakEven.needed} needed in each tier; ${rework}`;
  }
  if (breakEven.status === "not read") {
    return `${TITLE} not read: ${breakEven.reason}; ${rework}; ${mediansText(breakEven)}`;
  }
  return `${TITLE}: ${breakEven.reworkRoundsPerMergedChange} rework rounds per merged change at which ${haiku.tier}'s median all-in cost reaches ${pooled(sonnet)}'s; ${rework}; ${mediansText(breakEven)}; one rework round adds ${money(breakEven.costPerReworkRound)}`;
}

export function breakEvenReportLines({
  breakEven,
  breakEvenSplit,
  reviewRounds,
  reviewRoundsSplit,
}: Pick<
  FlowReport,
  "breakEven" | "breakEvenSplit" | "reviewRounds" | "reviewRoundsSplit"
>): string[] {
  const whole = breakEvenLine(breakEven, reviewRounds);
  if (breakEvenSplit === undefined) {
    return [whole];
  }
  const { at, before, after } = breakEvenSplit;
  return [
    whole,
    `${TITLE} by writer tier, before ${at}:`,
    `  ${breakEvenLine(before, reviewRoundsSplit?.before)}`,
    `${TITLE} by writer tier, on or after ${at}:`,
    `  ${breakEvenLine(after, reviewRoundsSplit?.after)}`,
  ];
}
