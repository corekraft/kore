// The review hand-off (#2993): the seconds from a pull request's opening to its principles review
// starting, and from the start to its verdict, so the wait between `pr open` and the verdict can be
// split. Pure: the events and the window come in. The start is the `review.run` event labelled
// `started:<head>` that `review run` records when it launches the Reviewer pane.
import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./intervals.js";

const STARTED = /^started:[0-9a-f]{7,40}$/;
const VERDICT = /^(?:posted|unchanged):[0-9a-f]{7,40}$/;

/** The count and the nearest-rank p50 and p60 of one interval's seconds; each null when none was read. */
export interface IntervalFigure {
  count: number;
  p50Seconds: number | null;
  p60Seconds: number | null;
}

export interface ReviewHandoff {
  /** From the pull request's opening to the first review start. */
  openToStart: IntervalFigure;
  /** From the first review start to the first verdict recorded after it. */
  startToVerdict: IntervalFigure;
}

const at = (event: LedgerEvent): number => Date.parse(event.occurredAt);

/** The nearest-rank percentile of sorted values: the one at rank ceil(q × n); null for none. */
function percentile(sorted: number[], q: number): number | null {
  const rank = Math.max(Math.ceil(q * sorted.length), 1);
  return sorted[rank - 1] ?? null;
}

function figureOf(seconds: number[]): IntervalFigure {
  const sorted = [...seconds].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Seconds: percentile(sorted, 0.5),
    p60Seconds: percentile(sorted, 0.6),
  };
}

/** The earliest time of a PR's events that pass `keep` and are not before `from`; undefined for none. */
function earliest(
  events: LedgerEvent[],
  keep: (event: LedgerEvent) => boolean,
  from: number,
): number | undefined {
  const times = events
    .filter(keep)
    .map(at)
    .filter((t) => t >= from);
  return times.length === 0 ? undefined : Math.min(...times);
}

/** The two hand-off intervals over the pull requests that opened inside the window. */
export function reviewHandoff(
  events: LedgerEvent[],
  window: Span,
): ReviewHandoff {
  const byPull = new Map<number, LedgerEvent[]>();
  for (const event of events) {
    if (event.number !== undefined) {
      byPull.set(event.number, [...(byPull.get(event.number) ?? []), event]);
    }
  }
  const openToStart: number[] = [];
  const startToVerdict: number[] = [];
  for (const own of byPull.values()) {
    const opened = earliest(own, (e) => e.kind === "pr.opened", -Infinity);
    if (opened === undefined || opened < window[0] || opened >= window[1]) {
      continue;
    }
    const started = earliest(
      own,
      (e) => e.kind === "review.run" && STARTED.test(e.label ?? ""),
      opened,
    );
    if (started === undefined) {
      continue;
    }
    openToStart.push((started - opened) / 1000);
    const verdict = earliest(
      own,
      (e) => e.kind === "review.run" && VERDICT.test(e.label ?? ""),
      started,
    );
    if (verdict !== undefined) {
      startToVerdict.push((verdict - started) / 1000);
    }
  }
  return {
    openToStart: figureOf(openToStart),
    startToVerdict: figureOf(startToVerdict),
  };
}
