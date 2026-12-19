export interface HoldPeriod {
  since: Date;
  endedAt: Date | null;
}

interface Span {
  start: number;
  end: number;
}

const MS_PER_SECOND = 1000;

export function stageAgeSeconds(
  clockStart: Date,
  now: Date,
  holds: readonly HoldPeriod[],
): number {
  const startMs = clockStart.getTime();
  const nowMs = now.getTime();
  if (nowMs <= startMs) {
    return 0;
  }
  const heldMs = unionLength(clipSpans(holds, startMs, nowMs));
  const countedMs = nowMs - startMs - heldMs;
  return Math.max(0, Math.floor(countedMs / MS_PER_SECOND));
}

function clipSpans(
  holds: readonly HoldPeriod[],
  startMs: number,
  nowMs: number,
): Span[] {
  return holds
    .map((hold) => ({
      start: Math.max(hold.since.getTime(), startMs),
      end: Math.min(hold.endedAt?.getTime() ?? nowMs, nowMs),
    }))
    .filter((span) => span.end > span.start)
    .sort((a, b) => a.start - b.start);
}

function unionLength(sortedByStart: readonly Span[]): number {
  let total = 0;
  let reached = Number.NEGATIVE_INFINITY;
  for (const span of sortedByStart) {
    total += Math.max(0, span.end - Math.max(span.start, reached));
    reached = Math.max(reached, span.end);
  }
  return total;
}
