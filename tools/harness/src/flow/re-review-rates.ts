import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./intervals.js";

const STARTED = /^started:([0-9a-f]{7,40})(:delta:[0-9a-f]{7,40})?$/;
const VERDICT = /^(?:posted|unchanged):([0-9a-f]{7,40})$/;
const HEAD_LENGTH = 7;

export interface ReReviewRate {
  reviews: number;
  withFindings: number;
  rate: number | null;
}

export interface ReReviewRates {
  delta: ReReviewRate;
  full: ReReviewRate;
}

const at = (event: LedgerEvent): number => Date.parse(event.occurredAt);

const figure = (found: boolean[]): ReReviewRate => {
  const withFindings = found.filter(Boolean).length;
  return {
    reviews: found.length,
    withFindings,
    rate:
      found.length === 0
        ? null
        : Math.round((withFindings / found.length) * 10_000) / 10_000,
  };
};

export function reReviewRates(
  events: LedgerEvent[],
  window: Span,
): ReReviewRates {
  const byPull = new Map<number, LedgerEvent[]>();
  for (const event of events) {
    if (event.kind === "review.run" && event.number !== undefined) {
      byPull.set(event.number, [...(byPull.get(event.number) ?? []), event]);
    }
  }
  const delta: boolean[] = [];
  const full: boolean[] = [];
  for (const own of byPull.values()) {
    const ordered = [...own].sort((a, b) => at(a) - at(b));
    const verdicts = ordered.flatMap((e) => {
      const head = VERDICT.exec(e.label ?? "")?.[1];
      return head === undefined
        ? []
        : [{ head: head.slice(0, HEAD_LENGTH), at: at(e), event: e }];
    });
    for (const start of ordered) {
      const match = STARTED.exec(start.label ?? "");
      const head = match?.[1]?.slice(0, HEAD_LENGTH);
      if (
        head === undefined ||
        at(start) < window[0] ||
        at(start) >= window[1]
      ) {
        continue;
      }
      const earlier = verdicts.some(
        (v) => v.head !== head && v.at <= at(start),
      );
      const outcome = verdicts.find(
        (v) => v.head === head && v.at >= at(start),
      );
      if (!earlier || outcome === undefined) {
        continue;
      }
      (match?.[2] === undefined ? full : delta).push(
        (outcome.event.findings ?? 0) > 0,
      );
    }
  }
  return { delta: figure(delta), full: figure(full) };
}
