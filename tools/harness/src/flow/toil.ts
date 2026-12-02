import type { LedgerEvent } from "../ledger/index.js";
import { uncovered, type Span } from "./intervals.js";

export type ToilKind = "starting" | "stopping" | "waiting" | "retrying";

export interface Life {
  began: boolean;
  lastToolAt: number | undefined;
  failed: { tool: string | undefined; at: number } | undefined;
  waits: Span[];
  window: Span;
}

export const newLife = (first: LedgerEvent, window: Span): Life => ({
  began: first.kind === "pane.spawned" || first.kind === "session.start",
  lastToolAt: undefined,
  failed: undefined,
  waits: [],
  window,
});

export function chargeToil(
  add: (kind: ToilKind, ms: number) => void,
  event: LedgerEvent,
  at: number,
  start: number,
  life: Life,
) {
  const { window } = life;
  const gap = (from: number, to: number) => {
    const [a, b] = [Math.max(from, window[0]), Math.min(to, window[1])];
    return b > a ? uncovered([a, b], life.waits) : 0;
  };
  const isTool = event.kind === "tool.start" || event.kind === "tool.end";
  if (isTool && life.lastToolAt === undefined && life.began) {
    add("starting", gap(start, at));
  }
  if (event.kind === "tool.start") {
    if (life.failed !== undefined && life.failed.tool === event.tool) {
      add("retrying", gap(life.failed.at, at));
    }
    life.failed = undefined;
    life.lastToolAt = at;
  } else if (event.kind === "tool.end") {
    life.lastToolAt = at;
    life.failed =
      event.outcome === "failure" ? { tool: event.tool, at } : undefined;
  } else if (
    (event.kind === "pane.closed" ||
      event.kind === "session.stop" ||
      (event.kind === "pane.finished" && event.source === "terminal")) &&
    life.lastToolAt !== undefined
  ) {
    add("stopping", gap(life.lastToolAt, at));
  }
}
