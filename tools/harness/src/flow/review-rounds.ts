import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import {
  headNamings,
  isReviewedAtHead,
  sendBackHeadOf,
  verdictsOf,
} from "./review-heads.js";
import { inWindow, type Span } from "./scope.js";
import { linkedAgents, pricedLaunches, tierOfLinked } from "./writer-join.js";
import { reworkSendsIn } from "./writer-tier-figures.js";

export interface TierReviewRounds {
  mergedChanges: number;
  failedReviewRounds: number;
  failedReviewRoundsPerMergedChange: number | null;
  rework: number;
  reworkPerMergedChange: number | null;
  reviewedChanges: number;
  reviewCoverage: number | null;
}

export interface UnlinkedReviewRounds {
  mergedChanges: number;
  failedReviewRounds: number;
  reviewedChanges: number;
  reviewCoverage: number | null;
}

export interface ReviewRounds {
  tiers: Record<string, TierReviewRounds>;
  unlinked: UnlinkedReviewRounds;
}

export const NO_REVIEW_ROUNDS: ReviewRounds = {
  tiers: {},
  unlinked: {
    mergedChanges: 0,
    failedReviewRounds: 0,
    reviewedChanges: 0,
    reviewCoverage: null,
  },
};

const round = (value: number) => Math.round(value * 10_000) / 10_000;
const rate = (count: number, of: number) =>
  of === 0 ? null : round(count / of);

interface FailedRound {
  number: number | undefined;
  key: string;
}

function failedRoundsIn(events: LedgerEvent[], span: Span): FailedRound[] {
  const seen = new Map<string, FailedRound>();
  const add = (
    number: number | undefined,
    head: string | undefined,
    id: string,
  ) => {
    const key =
      number === undefined || head === undefined
        ? `event:${id}`
        : `${number}\0${head}`;
    seen.set(key, { number, key });
  };
  for (const v of verdictsOf(events)) {
    if ((v.findings ?? 0) > 0 && inWindow(span, v.at)) {
      add(v.number, v.head, `${v.number}\0${v.head}`);
    }
  }
  for (const e of events) {
    if (e.kind === "send-back" && inWindow(span, time(e))) {
      add(e.number, sendBackHeadOf(e), e.id);
    }
  }
  return [...seen.values()];
}

export function reviewRoundsIn(
  events: LedgerEvent[],
  span: Span,
  tiers: string[],
): ReviewRounds {
  const launches = pricedLaunches(events);
  const agents = linkedAgents(events);
  const tierOf = (number: number | undefined): string | undefined => {
    const agent = number === undefined ? undefined : agents.get(number);
    return agent === undefined ? undefined : tierOfLinked(launches, agent);
  };
  const failed = failedRoundsIn(events, span);
  const verdicts = verdictsOf(events);
  const namings = headNamings(events);
  const mergedChanges = events.flatMap((e) =>
    e.kind === "pr.merged" && e.number !== undefined && inWindow(span, time(e))
      ? [
          {
            number: e.number,
            reviewed: isReviewedAtHead(e.number, time(e), verdicts, namings),
          },
        ]
      : [],
  );
  const rework = reworkSendsIn(events, span);
  const rowOf = (tier: string | undefined) => {
    const merged = mergedChanges.filter((m) => tierOf(m.number) === tier);
    const reviewedChanges = merged.filter((m) => m.reviewed).length;
    return {
      mergedChanges: merged.length,
      failedReviewRounds: failed.filter((f) => tierOf(f.number) === tier)
        .length,
      reviewedChanges,
      reviewCoverage: rate(reviewedChanges, merged.length),
    };
  };
  return {
    tiers: Object.fromEntries(
      tiers.map((tier): [string, TierReviewRounds] => {
        const row = rowOf(tier);
        const reworked = rework.get(tier) ?? 0;
        return [
          tier,
          {
            mergedChanges: row.mergedChanges,
            failedReviewRounds: row.failedReviewRounds,
            failedReviewRoundsPerMergedChange: rate(
              row.failedReviewRounds,
              row.mergedChanges,
            ),
            rework: reworked,
            reworkPerMergedChange: rate(reworked, row.mergedChanges),
            reviewedChanges: row.reviewedChanges,
            reviewCoverage: row.reviewCoverage,
          },
        ];
      }),
    ),
    unlinked: rowOf(undefined),
  };
}
