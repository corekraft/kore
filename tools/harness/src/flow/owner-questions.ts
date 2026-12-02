import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const DEFAULT_QUESTION_DAYS = 7;
const DAY_MS = 86_400_000;

export interface OwnerQuestions {
  trailingDays: number;
  questions: number;
  merged: number;
  perMerged: number | null;
  trailingAverage: number | null;
  worsened: boolean;
}

export interface OwnerQuestionOptions {
  trailingDays: number;
  asOf: Date;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

function countIn(events: LedgerEvent[], span: Span) {
  const inSpan = events.filter((e) => inWindow(span, time(e)));
  return {
    questions: inSpan.filter((e) => e.kind === "owner.asked").length,
    merged: inSpan.filter((e) => e.kind === "pr.merged").length,
  };
}

export function ownerQuestions(
  events: LedgerEvent[],
  window: Span,
  { trailingDays, asOf }: OwnerQuestionOptions,
): OwnerQuestions {
  const end = Number.isFinite(window[0]) ? window[0] : asOf.getTime();
  const trailing: Span = [end - trailingDays * DAY_MS, end];
  const now = countIn(events, window);
  const before = countIn(events, trailing);
  const perMerged = now.merged === 0 ? null : round(now.questions / now.merged);
  const trailingAverage =
    before.merged === 0 ? null : round(before.questions / before.merged);
  return {
    trailingDays,
    questions: now.questions,
    merged: now.merged,
    perMerged,
    trailingAverage,
    worsened:
      perMerged !== null &&
      trailingAverage !== null &&
      perMerged > trailingAverage,
  };
}
