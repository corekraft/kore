import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const DEFAULT_REVIEW_DAYS = 7;
const DAY_MS = 86_400_000;

const VERDICT = /^(?:posted|unchanged):([0-9a-f]{7,40})$/;
const RESAMPLE = /^resample:[0-9a-f]{7,40}$/;

export interface ReviewMisses {
  trailingDays: number;
  reviews: number;
  unrecorded: number;
  passedRuleBreak: {
    count: number;
    ratio: number | null;
    trailingAverage: number | null;
    worsened: boolean;
  };
  foundViolation: {
    count: number;
    share: number | null;
    trailingAverage: number | null;
  };
  resample: {
    count: number;
    found: number;
    share: number | null;
  };
}

export interface ReviewMissOptions {
  trailingDays?: number;
  asOf: Date;
}

interface Review {
  number: number;
  head: string;
  at: number;
  findings: number | undefined;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

function reviewsOf(events: LedgerEvent[]): Review[] {
  const first = new Map<string, Review>();
  for (const e of events) {
    const head = VERDICT.exec(e.label ?? "")?.[1];
    if (
      e.kind !== "review.run" ||
      e.number === undefined ||
      head === undefined
    ) {
      continue;
    }
    const key = `${e.number}\0${head}`;
    const at = time(e);
    const prior = first.get(key);
    if (prior === undefined || at < prior.at) {
      first.set(key, { number: e.number, head, at, findings: e.findings });
    }
  }
  return [...first.values()];
}

interface Tally {
  reviews: number;
  unrecorded: number;
  found: number;
  passedRuleBreak: number;
}

function tally(
  reviews: Review[],
  span: Span,
  events: LedgerEvent[],
  asOf: number,
): Tally {
  const ruleBreaks = events.filter(
    (e) => e.kind === "send-back" && e.category === "rule-break",
  );
  const inSpan = reviews.filter((r) => inWindow(span, r.at));
  const recorded = inSpan.filter((r) => r.findings !== undefined);
  const passed = recorded.filter((r) => r.findings === 0);
  return {
    reviews: recorded.length,
    unrecorded: inSpan.length - recorded.length,
    found: recorded.filter((r) => (r.findings ?? 0) > 0).length,
    passedRuleBreak: passed.filter((r) =>
      ruleBreaks.some(
        (e) => e.number === r.number && time(e) > r.at && time(e) <= asOf,
      ),
    ).length,
  };
}

function resampleTally(
  events: LedgerEvent[],
  span: Span,
): ReviewMisses["resample"] {
  const reads = events.filter(
    (e) =>
      e.kind === "review.run" &&
      RESAMPLE.test(e.label ?? "") &&
      inWindow(span, time(e)),
  );
  const found = reads.filter((e) => (e.findings ?? 0) > 0).length;
  return {
    count: reads.length,
    found,
    share: reads.length === 0 ? null : round(found / reads.length),
  };
}

export function reviewMisses(
  events: LedgerEvent[],
  window: Span,
  { trailingDays = DEFAULT_REVIEW_DAYS, asOf }: ReviewMissOptions,
): ReviewMisses {
  const reviews = reviewsOf(events);
  const end = Number.isFinite(window[0]) ? window[0] : asOf.getTime();
  const trailing: Span = [end - trailingDays * DAY_MS, end];
  const now = tally(reviews, window, events, asOf.getTime());
  const before = tally(reviews, trailing, events, asOf.getTime());
  const ratio = (t: Tally) =>
    t.reviews === 0 ? null : round(t.passedRuleBreak / t.reviews);
  const share = (t: Tally) =>
    t.reviews === 0 ? null : round(t.found / t.reviews);
  const current = ratio(now);
  const average = ratio(before);
  return {
    trailingDays,
    reviews: now.reviews,
    unrecorded: now.unrecorded,
    passedRuleBreak: {
      count: now.passedRuleBreak,
      ratio: current,
      trailingAverage: average,
      worsened: current !== null && average !== null && current > average,
    },
    foundViolation: {
      count: now.found,
      share: share(now),
      trailingAverage: share(before),
    },
    resample: resampleTally(events, window),
  };
}
