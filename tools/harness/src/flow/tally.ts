import { STAGES, type Stage } from "./stages.js";
import type { ToilKind } from "./toil.js";
import { widen, wipOf, type Wip } from "./wip.js";
import type { Span } from "./intervals.js";
import { clipMs } from "./scope.js";
import { maxOf, minOf } from "./fold.js";

export interface Toil {
  startingSeconds: number;
  stoppingSeconds: number;
  waitingSeconds: number;
  retryingSeconds: number;
}

export interface StageTotals {
  stage: Stage;
  activeSeconds: number;
  waitingSeconds: number;
  events: number;
  toil: Toil;
  wip: Wip;
}

interface StageMillis {
  activeMs: number;
  waitingMs: number;
  events: number;
  toilMs: Record<ToilKind, number>;
}

const emptyMillis = (): StageMillis => ({
  activeMs: 0,
  waitingMs: 0,
  events: 0,
  toilMs: { starting: 0, stopping: 0, waiting: 0, retrying: 0 },
});

export class Tally {
  readonly totals = new Map<Stage, StageMillis>(
    STAGES.map((stage) => [stage, emptyMillis()]),
  );

  constructor(readonly window: Span = [-Infinity, Infinity]) {}

  private readonly open = new Map<Stage, Span[]>(
    STAGES.map((stage) => [stage, []]),
  );
  private readonly activeSpans: Span[] = [];
  private current = new Map<Stage, Span>();

  beginIdea() {
    this.current = new Map();
  }

  present(stage: Stage, from: number, to: number) {
    const clipped: Span = [
      Math.max(from, this.window[0]),
      Math.min(to, this.window[1]),
    ];
    const kept =
      from === to
        ? from >= this.window[0] && from < this.window[1]
        : clipped[1] > clipped[0];
    if (kept) {
      this.current.set(stage, widen(this.current.get(stage), clipped));
    }
  }

  endIdea() {
    for (const [stage, span] of this.current) {
      (this.open.get(stage) as Span[]).push(span);
    }
  }

  range(): Span {
    const all = [...this.open.values()].flat();
    const [lo, hi] = this.window;
    const held: Span =
      all.length === 0
        ? [0, 0]
        : [minOf(all.map(([from]) => from)), maxOf(all.map(([, to]) => to))];
    return [
      Number.isFinite(lo) ? lo : held[0],
      Number.isFinite(hi) ? hi : held[1],
    ];
  }

  addMs(stage: Stage, field: "activeMs" | "waitingMs", ms: number) {
    (this.totals.get(stage) as StageMillis)[field] += ms;
  }

  add(stage: Stage, field: "activeMs" | "waitingMs", from: number, to: number) {
    (this.totals.get(stage) as StageMillis)[field] += clipMs(
      this.window,
      from,
      to,
    );
    if (field === "activeMs") {
      this.activeSpans.push([from, to]);
    }
  }

  activeSecondsIn(span: Span): number {
    const ms = this.activeSpans.reduce(
      (sum, [from, to]) => sum + clipMs(span, from, to),
      0,
    );
    return ms / 1000;
  }

  addToil(stage: Stage, kind: ToilKind, from: number, to: number) {
    (this.totals.get(stage) as StageMillis).toilMs[kind] += clipMs(
      this.window,
      from,
      to,
    );
  }

  addToilMs(stage: Stage, kind: ToilKind, ms: number) {
    (this.totals.get(stage) as StageMillis).toilMs[kind] += ms;
  }

  count(stage: Stage) {
    (this.totals.get(stage) as StageMillis).events += 1;
  }

  stages(): StageTotals[] {
    const range = this.range();
    return STAGES.map((stage) => {
      const { activeMs, waitingMs, events, toilMs } = this.totals.get(
        stage,
      ) as StageMillis;
      return {
        stage,
        activeSeconds: activeMs / 1000,
        waitingSeconds: waitingMs / 1000,
        events,
        toil: {
          startingSeconds: toilMs.starting / 1000,
          stoppingSeconds: toilMs.stopping / 1000,
          waitingSeconds: toilMs.waiting / 1000,
          retryingSeconds: toilMs.retrying / 1000,
        },
        wip: wipOf(this.open.get(stage) as Span[], range),
      };
    });
  }
}
