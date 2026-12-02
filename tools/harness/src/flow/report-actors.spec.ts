import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { githubWaits } from "./github-waits.js";
import { buildReport } from "./report.js";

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
  it("gathers a pane's 30k events into its one life, without copying the pane's list", () => {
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
