import type { LedgerEvent, RetroOrigin } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import { time } from "./github-waits.js";
import { sourceSplit } from "./ledger-source.js";
import { inWindow, type Span } from "./scope.js";

export type { Span };
const insufficient = (reason: string): Insufficient => ({
  status: "insufficient",
  reason,
});

const TERMINAL_READS_REASON = "the retro scan counts herdr pane reads only";
const TERMINAL_SENDS_REASON =
  "the retro scan counts no raw terminal sends, so no terminal share is read";
const SIGNED_SHORT_REASON =
  "the ledger holds more terminal sends than the scan counted as signed";

export { handoverCount, type HandoverCount } from "./handover-count.js";
export { compactionCount, type CompactionCount } from "./compaction-count.js";
export {
  mainSessionSetups,
  type MainSessionSetups,
} from "./main-session-setups.js";

export const MIN_FINISHED_PANES = 10;

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export interface Insufficient {
  status: "insufficient";
  reason: string;
}

export type PollFigure =
  | Insufficient
  | {
      status: "ok";
      pollMinutes: number;
      merged: number;
      perMerged: number;
    };

export type ReadFigure =
  | Insufficient
  | {
      status: "ok";
      reads: number;
      finished: number;
      perFinished: number;
    };

export type ShareFigure =
  | Insufficient
  | {
      status: "ok";
      signed: number;
      raw: number;
      share: number;
    };

export interface MainSessionFigures {
  foregroundPollMinutesPerMerged: PollFigure;
  paneReadsPerFinishedPane: ReadFigure;
  signedSendShare: ShareFigure;
}

type Scan = LedgerEvent & RetroOrigin;
const isScan = (event: LedgerEvent): event is Scan =>
  event.kind === "retro.main-session";

function scansIn(events: LedgerEvent[], window: Span): Scan[] {
  const latest = new Map<string, Scan>();
  for (const event of events) {
    if (!isScan(event) || !inWindow(window, Date.parse(event.windowStart))) {
      continue;
    }
    const prior = latest.get(event.windowStart);
    if (prior === undefined || time(event) > time(prior)) {
      latest.set(event.windowStart, event);
    }
  }
  return [...latest.values()];
}

function countIn(
  events: LedgerEvent[],
  kind: LedgerEvent["kind"],
  spans: Span[],
): number {
  return events.filter(
    (event) =>
      event.kind === kind && spans.some((span) => inWindow(span, time(event))),
  ).length;
}

function insufficientReason(
  scans: number,
  merged: number,
  finished: number,
  minMergedChanges: number,
): string | undefined {
  if (scans === 0) {
    return "no retro scan recorded in the window";
  }
  if (merged < minMergedChanges) {
    return `${merged} of ${minMergedChanges} merged changes needed`;
  }
  if (finished < MIN_FINISHED_PANES) {
    return `${finished} of ${MIN_FINISHED_PANES} finished panes needed`;
  }
  return undefined;
}

export function mainSessionFigures(
  events: LedgerEvent[],
  window: Span,
  cost: Partial<CostOptions> = {},
): MainSessionFigures {
  const scans = scansIn(events, window);
  const split = sourceSplit(events);
  const herdr = split.view(events, "herdr");
  const spans: Span[] = scans.map((scan) => [
    Date.parse(scan.windowStart),
    Date.parse(scan.windowEnd),
  ]);
  const merged = countIn(events, "pr.merged", spans);
  const finished = countIn(herdr, "pane.finished", spans);
  const gate = insufficientReason(
    scans.length,
    merged,
    finished,
    { ...DEFAULT_COST, ...cost }.minMergedChanges,
  );
  const sum = (pick: (scan: Scan) => number) =>
    scans.reduce((total, scan) => total + pick(scan), 0);
  const pollMinutes = sum((scan) => scan.pollMinutes);
  const reads = sum((scan) => scan.paneReads);
  const terminalSends = countIn(
    events.filter(
      (e) =>
        e.source === "terminal" &&
        e.kind === "session.send" &&
        e.senderRole === undefined,
    ),
    "session.send",
    spans,
  );
  const signed = sum((scan) => scan.signedSends) - terminalSends;
  const raw = sum((scan) => scan.rawSends);
  if (gate !== undefined) {
    return {
      foregroundPollMinutesPerMerged: insufficient(gate),
      paneReadsPerFinishedPane: insufficient(gate),
      signedSendShare: insufficient(gate),
    };
  }
  return {
    foregroundPollMinutesPerMerged: {
      status: "ok",
      pollMinutes: round(pollMinutes),
      merged,
      perMerged: round(pollMinutes / merged),
    },
    paneReadsPerFinishedPane: {
      status: "ok",
      reads,
      finished,
      perFinished: round(reads / finished),
    },
    signedSendShare: signedShare(signed, raw),
  };
}

function signedShare(signed: number, raw: number): ShareFigure {
  if (signed < 0) {
    return insufficient(SIGNED_SHORT_REASON);
  }
  if (signed + raw === 0) {
    return insufficient("no pane sends in the window");
  }
  return { status: "ok", signed, raw, share: round(signed / (signed + raw)) };
}

export function terminalMainSession(): Pick<
  MainSessionFigures,
  "paneReadsPerFinishedPane" | "signedSendShare"
> {
  return {
    paneReadsPerFinishedPane: {
      status: "insufficient",
      reason: TERMINAL_READS_REASON,
    },
    signedSendShare: { status: "insufficient", reason: TERMINAL_SENDS_REASON },
  };
}
