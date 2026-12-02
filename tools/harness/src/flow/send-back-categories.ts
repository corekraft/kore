import {
  SEND_BACK_CATEGORIES,
  type LedgerEvent,
  type SendBackCategory,
} from "../ledger/index.js";
import { closedIdeas } from "./cost.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";
import {
  legacySpan,
  otherShareOf,
  type OtherShare,
} from "./send-back-share.js";

export const OTHER_SHARE_THRESHOLD = 0.1;

export interface CategoryCounts extends OtherShare {
  byCategory: Record<SendBackCategory, number>;
  legacy: number;
  uncategorised: number;
  otherThreshold: number;
}

export interface SendBackCategoryReport {
  perPrHead: CategoryCounts;
  perMergedChange: CategoryCounts;
}

const headOf = (e: LedgerEvent): string =>
  /@([0-9a-f]{7,40})$/.exec(e.label ?? "")?.[1] ?? `event:${e.id}`;

function countSendBacks(events: LedgerEvent[], window: Span) {
  const byCategory = Object.fromEntries(
    SEND_BACK_CATEGORIES.map((c) => [c, 0]),
  ) as Record<SendBackCategory, number>;
  const legacyWindow = legacySpan(window);
  const seen = new Set<string>();
  let legacy = 0;
  let uncategorised = 0;
  for (const e of events) {
    if (e.kind !== "send-back" || !inWindow(window, time(e))) {
      continue;
    }
    const key = `${e.number}\0${headOf(e)}\0${e.category ?? ""}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (inWindow(legacyWindow, time(e))) {
      legacy += 1;
    } else if (e.category === undefined) {
      uncategorised += 1;
    } else {
      byCategory[e.category] += 1;
    }
  }
  return { byCategory, legacy, uncategorised };
}

export function sendBackCategories(
  events: LedgerEvent[],
  window: Span,
  minCategorised: number,
): CategoryCounts {
  const { byCategory, legacy, uncategorised } = countSendBacks(events, window);
  return {
    byCategory,
    legacy,
    uncategorised,
    otherThreshold: OTHER_SHARE_THRESHOLD,
    ...otherShareOf(byCategory, minCategorised, OTHER_SHARE_THRESHOLD),
  };
}

export function sendBacksInRange(events: LedgerEvent[], window: Span): number {
  const counts = countSendBacks(events, window);
  return (
    counts.legacy +
    counts.uncategorised +
    Object.values(counts.byCategory).reduce((sum, n) => sum + n, 0)
  );
}

export function categoryReport(
  named: LedgerEvent[],
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  minCategorised: number,
): SendBackCategoryReport {
  const merged = closedIdeas(byIdea, window).flatMap((c) => c.own);
  return {
    perPrHead: sendBackCategories(named, window, minCategorised),
    perMergedChange: sendBackCategories(merged, window, minCategorised),
  };
}
