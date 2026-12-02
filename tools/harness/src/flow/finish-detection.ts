import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { finishLag, type FinishLag } from "./finish-lag.js";
import { splitUndetected } from "./finish-late.js";
import { inWindow, type Span } from "./scope.js";

export const DETECTION_WINDOW_SECONDS = 300;

export interface FinishDetection {
  windowSeconds: number;
  results: number;
  detected: number;
  undetected: number;
  neverNoticed: number;
  late: number;
  medianLagSeconds: number | null;
  lagMinutes: FinishLag;
}

interface Finish {
  pane: string;
  at: number;
  used: boolean;
}

const round = (value: number) => Math.round(value * 10) / 10;

function median(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const middle =
    sorted.length % 2 === 1
      ? (sorted[mid] as number)
      : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
  return round(middle);
}

function nearest(
  finishes: Finish[],
  pane: string,
  at: number,
): Finish | undefined {
  const limit = DETECTION_WINDOW_SECONDS * 1000;
  return finishes
    .filter((f) => !f.used && f.pane === pane && Math.abs(f.at - at) <= limit)
    .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
}

export function finishDetection(
  events: LedgerEvent[],
  window: Span,
): FinishDetection {
  const finishes: Finish[] = events
    .filter(
      (e): e is LedgerEvent & { pane: string } =>
        e.kind === "pane.finished" && e.pane !== undefined,
    )
    .map((e) => ({ pane: e.pane, at: time(e), used: false }));
  const results = events
    .filter(
      (e): e is LedgerEvent & { pane: string } =>
        e.kind === "session.result" &&
        e.pane !== undefined &&
        inWindow(window, time(e)),
    )
    .sort((a, b) => time(a) - time(b));
  const lags: number[] = [];
  const undetected: { pane: string; at: number }[] = [];
  for (const result of results) {
    const at = time(result);
    const match = nearest(finishes, result.pane, at);
    if (match !== undefined) {
      match.used = true;
      lags.push(Math.max(0, match.at - at) / 1000);
    } else {
      undetected.push({ pane: result.pane, at });
    }
  }
  const split = splitUndetected(undetected, finishes);
  return {
    windowSeconds: DETECTION_WINDOW_SECONDS,
    results: results.length,
    detected: lags.length,
    undetected: undetected.length,
    neverNoticed: split.neverNoticed,
    late: split.late,
    medianLagSeconds: median(lags),
    lagMinutes: finishLag([...lags, ...split.lagSeconds]),
  };
}
