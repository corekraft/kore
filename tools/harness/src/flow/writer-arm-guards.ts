import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { sendBacksInRange } from "./send-back-categories.js";
import { ownerMinutesIn } from "./writer-tier-figures.js";
import { latestResults } from "./writer-usage.js";

export interface ArmGuards {
  blockedShare: number | null;
  sendBacksPerMergedChange: number | null;
  ownerMinutesPerMergedChange: number | null;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export function armGuards(
  events: LedgerEvent[],
  span: Span,
  numbers: number[],
  writers: string[],
): ArmGuards {
  const n = numbers.length;
  const numberSet = new Set(numbers);
  const results = latestResults(events, span[1]);
  const finished = writers.filter((agent) => results.has(agent));
  const blocked = finished.filter(
    (agent) => results.get(agent)?.result === "blocked",
  );
  const sendBacks = sendBacksInRange(
    events.filter(
      (e) =>
        e.kind === "send-back" &&
        e.number !== undefined &&
        numberSet.has(e.number),
    ),
    span,
  );
  const minutes = ownerMinutesIn(events, span, numbers);
  return {
    blockedShare:
      finished.length === 0 ? null : round(blocked.length / finished.length),
    sendBacksPerMergedChange: n === 0 ? null : round(sendBacks / n),
    ownerMinutesPerMergedChange: n === 0 ? null : round(minutes / n),
  };
}
