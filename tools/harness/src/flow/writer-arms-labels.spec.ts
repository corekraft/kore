import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { writerArmsIn } from "./writer-arms.js";
import { event } from "./writer-cost-support.js";

// Every collaborator is mocked (ADR 0098), so the only pass over the events is the one that
// gathers each session's labels: one merged change, PR 100 on the Haiku arm, joins to the writer
// session h1.
vi.mock("./bootstrap-interval.js", () => ({
  bootstrapDifferenceInterval: vi.fn(),
}));
vi.mock("./randomized-launches.js", () => ({
  exclusionOf: () => undefined,
  windowEffortOf: () => ({ effort: "high", from: "setting" }),
}));
vi.mock("./writer-arm-guards.js", () => ({ armGuards: () => ({}) }));
vi.mock("./writer-join.js", () => ({
  linkedAgents: () => new Map([[100, "h1"]]),
  pricedLaunches: () => new Map(),
  launchOfLinked: () => ({ effort: "high" }),
}));
vi.mock("./writer-attribution.js", () => ({
  writerDollarsIn: () => ({
    changes: [
      {
        number: 100,
        tier: "claude-haiku-5-5",
        writer: 1,
        reviewer: 0,
        unpriced: [],
      },
    ],
    shared: {
      judge: 0,
      orchestrate: 0,
      judgeUnpriced: [],
      orchestrateUnpriced: [],
    },
  }),
}));

describe("writer arms: one writer session labelled 30k times", () => {
  // Copying a session's labels on each append is quadratic: 30k appends take about 5 s, so this
  // fails at its 2000 ms timeout there, and takes milliseconds appending in place.
  it("gives its merged change the session's one label, gathering 30k labels without copying the session's list", () => {
    const labelled = event(1, "session.labelled", {
      session: "h1",
      label: "harness",
    });
    const events = Array<LedgerEvent>(30_000).fill(labelled);
    const arms = writerArmsIn(
      events,
      [0, 1],
      {},
      { minMergedChanges: 1, windowEffort: "high" },
    );
    expect(arms.strata.map((row) => row.label)).toEqual(["harness"]);
    expect(arms.unlabelled).toBe(0);
  }, 2000);
});
