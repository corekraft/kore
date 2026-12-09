import type { LedgerEvent } from "../ledger/index.js";
import { APPROVAL_LABEL, type Stage } from "./stages.js";
import { uncovered, type Span } from "./intervals.js";
import type { Tally } from "./tally.js";

export const time = (event: LedgerEvent) => Date.parse(event.occurredAt);

export function firstTime(
  events: LedgerEvent[],
  match: (e: LedgerEvent) => boolean,
) {
  return events
    .filter(match)
    .map(time)
    .sort((a, b) => a - b)[0];
}

export type GithubWait = [stage: Stage, start: number, stop: number];

function earliestByNumber(events: LedgerEvent[], kind: string) {
  const earliest = new Map<number | undefined, number>();
  for (const event of events.filter((e) => e.kind === kind)) {
    const known = earliest.get(event.number);
    earliest.set(
      event.number,
      known === undefined ? time(event) : Math.min(known, time(event)),
    );
  }
  return earliest;
}

function mergeSpans(
  events: LedgerEvent[],
  fallback: number,
): [start: number, stop: number][] {
  const mergedAt = earliestByNumber(events, "pr.merged");
  const openings = earliestByNumber(events, "pr.opened");
  const starts = [...openings.values()].sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (const [number, start] of openings) {
    const next = starts.find((other) => other > start);
    const stop = mergedAt.get(number) ?? next ?? fallback;
    if (stop > start) {
      spans.push([start, stop]);
    }
  }
  return spans
    .sort((a, b) => a[0] - b[0])
    .reduce<[number, number][]>((joined, [start, stop]) => {
      const last = joined.at(-1);
      if (last !== undefined && start <= last[1]) {
        last[1] = Math.max(last[1], stop);
      } else {
        joined.push([start, stop]);
      }
      return joined;
    }, []);
}

export function githubSpans(events: LedgerEvent[], asOf: number): GithubWait[] {
  const closed = firstTime(events, (e) => e.kind === "issue.closed");
  const approval = firstTime(events, (e) => e.kind === "issue.opened");
  const approved = firstTime(
    events,
    (e) => e.kind === "issue.labelled" && e.label === APPROVAL_LABEL,
  );
  const spans: GithubWait[] = [];
  if (approval !== undefined) {
    const stop = approved ?? closed ?? asOf;
    if (stop > approval) {
      spans.push(["await approval", approval, stop]);
    }
  }
  for (const [start, stop] of mergeSpans(events, closed ?? asOf)) {
    spans.push(["merge", start, stop]);
  }
  return spans;
}

export function githubWaits(tally: Tally, waits: GithubWait[], holes: Span[]) {
  const [lo, hi] = tally.window;
  for (const [stage, start, stop] of waits) {
    tally.present(stage, start, stop);
    const from = Math.max(start, lo);
    const to = Math.min(stop, hi);
    if (to > from) {
      tally.addMs(stage, "waitingMs", uncovered([from, to], holes));
    }
  }
}
