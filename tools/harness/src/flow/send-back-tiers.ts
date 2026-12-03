import {
  SEND_BACK_CATEGORIES,
  type LedgerEvent,
  type SendBackCategory,
} from "../ledger/index.js";
import {
  OTHER_SHARE_THRESHOLD,
  sendBackCategories,
  type CategoryCounts,
} from "./send-back-categories.js";
import { DEFAULT_MIN_CATEGORISED_SEND_BACKS } from "./cost.js";
import type { Span } from "./scope.js";
import {
  linkedAgents,
  mergedTierJoins,
  pricedLaunches,
  tierOfLinked,
} from "./writer-join.js";
import { reworkSendsIn } from "./writer-tier-figures.js";

export interface TierSendBacks {
  mergedChanges: number;
  sendBacks: CategoryCounts;
  rework: number;
  reworkPerMergedChange: number | null;
}

export interface UnlinkedSendBacks {
  mergedChanges: number;
  sendBacks: CategoryCounts;
}

export interface SendBackTiers {
  tiers: Record<string, TierSendBacks>;
  unlinked: UnlinkedSendBacks;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const NO_SEND_BACK_COUNTS: CategoryCounts = {
  byCategory: Object.fromEntries(
    SEND_BACK_CATEGORIES.map((c) => [c, 0]),
  ) as Record<SendBackCategory, number>,
  legacy: 0,
  uncategorised: 0,
  otherThreshold: OTHER_SHARE_THRESHOLD,
  categorised: 0,
  otherShare: null,
  minCategorised: DEFAULT_MIN_CATEGORISED_SEND_BACKS,
  otherReading: "insufficient",
  otherOverThreshold: false,
};

export const NO_SEND_BACK_TIERS: SendBackTiers = {
  tiers: {},
  unlinked: { mergedChanges: 0, sendBacks: NO_SEND_BACK_COUNTS },
};

export function sendBackTiersIn(
  events: LedgerEvent[],
  span: Span,
  tiers: string[],
  minCategorised: number,
): SendBackTiers {
  const launches = pricedLaunches(events);
  const agents = linkedAgents(events);
  const tierOfNumber = (number: number | undefined): string | undefined => {
    const agent = number === undefined ? undefined : agents.get(number);
    return agent === undefined ? undefined : tierOfLinked(launches, agent);
  };
  const sendBacks = events.filter((e) => e.kind === "send-back");
  const joins = mergedTierJoins(events, span);
  const rework = reworkSendsIn(events, span);
  const rows = Object.fromEntries(
    tiers.map((tier): [string, TierSendBacks] => {
      const mergedChanges = joins.joined.get(tier) ?? 0;
      const reworked = rework.get(tier) ?? 0;
      return [
        tier,
        {
          mergedChanges,
          sendBacks: sendBackCategories(
            sendBacks.filter((e) => tierOfNumber(e.number) === tier),
            span,
            minCategorised,
          ),
          rework: reworked,
          reworkPerMergedChange:
            mergedChanges === 0 ? null : round(reworked / mergedChanges),
        },
      ];
    }),
  );
  return {
    tiers: rows,
    unlinked: {
      mergedChanges: joins.unjoinable,
      sendBacks: sendBackCategories(
        sendBacks.filter((e) => tierOfNumber(e.number) === undefined),
        span,
        minCategorised,
      ),
    },
  };
}
