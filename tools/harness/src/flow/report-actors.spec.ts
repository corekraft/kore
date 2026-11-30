import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { githubWaits } from "./github-waits.js";
import { buildReport } from "./report.js";

// Every collaborator is mocked (ADR 0098) with plain functions, not spies: a spy records each
// call, and the case below makes several calls for each of its 30k events. An event's id is
// its time in milliseconds; each event maps to the write stage, and none is in the window, so
// only the pane's own time is charged.
const state = vi.hoisted((): { events: LedgerEvent[] } => ({ events: [] }));
vi.mock("./github-waits.js", () => ({
  time: (e: { id: string }) => Number(e.id),
  firstTime: () => undefined,
  githubWaits: vi.fn(),
}));
vi.mock("./stage-of.js", () => ({
  stageResolver: () => () => "write",
  roleResolver: () => () => undefined,
}));
vi.mock("./select.js", () => ({
  groupByIdea: () => ({
    byIdea: new Map([["#1", state.events]]),
    unattributed: 0,
    orphans: [],
    named: [],
    landed: undefined,
  }),
  select: () => new Map([["#1", { own: state.events, waits: [] }]]),
}));
vi.mock("./toil.js", () => ({
  chargeToil: () => undefined,
  newLife: () => ({ waits: [] }),
}));
vi.mock("./tally.js", () => ({
  Tally: class {
    readonly window = [0, 1000];
    readonly totals = new Map([["write", { waitingMs: 0 }]]);
    beginIdea() {}
    endIdea() {}
    count() {}
    present() {}
    addToil() {}
    addToilMs() {}
    add() {}
    stages() {
      return [];
    }
  },
}));
vi.mock("./scope.js", () => ({
  inWindow: () => false,
  scopeOf: () => ({ since: null, until: null, ideas: null }),
  windowOf: () => [0, 1000],
}));
vi.mock("./idea-metrics.js", () => ({
  firstClosed: () => undefined,
  COST_KINDS: new Set(),
  DEFAULT_HOST_DAYS: 7,
  ideaMetrics: () => ({}),
  frictionMetrics: () => ({}),
  measureAttribution: () => ({}),
  guardBlocks: () => ({}),
  guardBlocksByRule: () => ({}),
  outcomes: () => ({}),
  hostPressure: () => ({}),
  questionFigures: () => ({}),
  reviewMisses: () => ({}),
  mergedChangeFigures: () => ({}),
  tierShares: () => ({}),
  unstampedSpawns: () => ({}),
}));
vi.mock("./source-figures.js", () => ({ sourceFigures: () => ({}) }));

/** A writer pane's event at a time in milliseconds. */
const writer = (ms: number, kind: LedgerEvent["kind"]): LedgerEvent => ({
  schema: 1,
  id: String(ms),
  source: "herdr",
  kind,
  occurredAt: new Date(ms).toISOString(),
  recordedAt: new Date(ms).toISOString(),
  pane: "x-writer",
});

describe("buildReport actor time over 30k events of one pane", () => {
  // Copying a pane's list on each append is quadratic: 30k appends take about 5 s, so this fails
  // at its 2000 ms timeout there, and takes milliseconds appending in place.
  it("gathers a pane's 30k events into its one life, without copying the pane's list", () => {
    // A spawn, then 29,999 closes: the first close ends the life, and the rest find it closed.
    const events = Array<LedgerEvent>(30_000).fill(writer(30, "pane.closed"));
    events[0] = writer(0, "pane.spawned");
    state.events = events;
    const report = buildReport(events, {
      asOf: new Date(1000),
      minCompletedIdeas: 1,
    });
    expect(report.unmappedEvents).toBe(0);
    expect(githubWaits).toHaveBeenCalledWith(expect.anything(), [], [[0, 30]]);
  }, 2000);
});
