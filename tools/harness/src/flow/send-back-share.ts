import type { SendBackCategory } from "../ledger/index.js";
import { splitSpanAt } from "./date-split.js";
import type { Span } from "./scope.js";

export const CATEGORY_REQUIRED_FROM = new Date("2026-11-16T00:00:00.000Z");

export type OtherReading = "insufficient" | "over" | "within";

export interface OtherShare {
  categorised: number;
  otherShare: number | null;
  minCategorised: number;
  otherReading: OtherReading;
  otherOverThreshold: boolean;
}

export const legacySpan = (window: Span): Span =>
  splitSpanAt(window, CATEGORY_REQUIRED_FROM).before;

export function otherShareOf(
  byCategory: Record<SendBackCategory, number>,
  minCategorised: number,
  threshold: number,
): OtherShare {
  const categorised = Object.values(byCategory).reduce((sum, n) => sum + n, 0);
  const otherShare = categorised === 0 ? null : byCategory.other / categorised;
  let otherReading: OtherReading = "insufficient";
  if (otherShare !== null && categorised >= minCategorised) {
    otherReading = otherShare > threshold ? "over" : "within";
  }
  return {
    categorised,
    otherShare,
    minCategorised,
    otherReading,
    otherOverThreshold: otherReading === "over",
  };
}
