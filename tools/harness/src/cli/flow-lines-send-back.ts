import { SEND_BACK_CATEGORIES } from "../ledger/index.js";
import {
  CATEGORY_REQUIRED_FROM,
  type CategoryCounts,
  type FlowReport,
  type SendBackTiers,
} from "../flow/index.js";
import { changes } from "./flow-lines-writer-cost.js";

function shareText(counts: CategoryCounts): string {
  if (counts.otherShare === null) {
    return "no categorised send-backs";
  }
  const share = `other ${Math.round(counts.otherShare * 100)}% of categorised`;
  if (counts.otherReading === "insufficient") {
    return `${share}, insufficient: ${counts.categorised} of ${counts.minCategorised} categorised send-backs needed`;
  }
  return counts.otherReading === "over"
    ? `${share}, over ${Math.round(counts.otherThreshold * 100)}%: the list may need an entry`
    : share;
}

function categoryLine(scope: string, counts: CategoryCounts): string {
  const byCategory = SEND_BACK_CATEGORIES.map(
    (c) => `${c} ${counts.byCategory[c]}`,
  ).join(", ");
  const cut = CATEGORY_REQUIRED_FROM.toISOString().slice(0, 10);
  return `Send-backs by category, ${scope}: ${byCategory}; legacy ${counts.legacy} (recorded before ${cut}, when a category became required); uncategorised ${counts.uncategorised}; categorised ${counts.categorised}; ${shareText(counts)}`;
}

export const sendBackCategoryLines = (
  categories: FlowReport["sendBackCategories"],
) => [
  categoryLine("per PR head", categories.perPrHead),
  categoryLine("per merged change", categories.perMergedChange),
];

function reworkText(row: SendBackTiers["tiers"][string]): string {
  const rate =
    row.reworkPerMergedChange === null
      ? "per merged change not read"
      : `${row.reworkPerMergedChange} per merged change`;
  return `rework ${row.rework} over ${changes(row.mergedChanges)}, ${rate}`;
}

export function sendBackTierLines(sendBackTiers: SendBackTiers): string[] {
  const tierLines = Object.entries(sendBackTiers.tiers).map(
    ([tier, row]) =>
      `${categoryLine(`writer tier ${tier}, ${changes(row.mergedChanges)}`, row.sendBacks)}; ${reworkText(row)}`,
  );
  const unlinked = `${categoryLine(`unlinked row (${changes(sendBackTiers.unlinked.mergedChanges)} with no writer tier)`, sendBackTiers.unlinked.sendBacks)}; rework not read, no writer tier`;
  return [...tierLines, unlinked];
}
