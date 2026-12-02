import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export interface UnstampedSpawns {
  total: number;
  withReason: number;
}

export function unstampedSpawns(
  events: LedgerEvent[],
  window: Span,
): UnstampedSpawns {
  const spawns = events.filter(
    (e) => e.kind === "spawn.unstamped" && inWindow(window, time(e)),
  );
  return {
    total: spawns.length,
    withReason: spawns.filter((e) => e.label !== undefined).length,
  };
}
