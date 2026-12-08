import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const REFUTING_SHARE = 0.07;

export interface AdvisorQuality {
  made: number;
  scheduled: number;
  overturned: number;
  perMade: number | null;
  refutingShare: number;
  refuted: boolean;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export function advisorQuality(
  events: LedgerEvent[],
  window: Span,
): AdvisorQuality {
  const inSpan = events.filter((e) => inWindow(window, time(e)));
  const made = inSpan.filter((e) => e.kind === "decision.made").length;
  const overturned = inSpan.filter(
    (e) => e.kind === "advisor.overturned",
  ).length;
  const scheduled = new Set(
    inSpan.filter((e) => e.kind === "decision.scheduled").map((e) => e.number),
  ).size;
  const perMade = made === 0 ? null : round(overturned / made);
  return {
    made,
    scheduled,
    overturned,
    perMade,
    refutingShare: REFUTING_SHARE,
    refuted: perMade !== null && perMade > REFUTING_SHARE,
  };
}
