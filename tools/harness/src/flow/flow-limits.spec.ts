import { describe, expect, it } from "vitest";
import {
  flowLimitsOf,
  type FlagFacts,
  type LimitsInput,
  type PullRequestFacts,
} from "./flow-limits.js";

// The flow limits are read from plain values; nothing here is stubbed, since the unit imports only types and constants.
const DAY = 86_400_000;
const ASOF = Date.parse("2026-11-29T00:00:00Z");
const at = (days: number) => new Date(ASOF + days * DAY);

/** An open pull request in the lane, created before as-of; each test overrides what it needs. */
function pull(overrides: Partial<PullRequestFacts> = {}): PullRequestFacts {
  return {
    number: 1,
    createdAt: at(-3),
    issueLabels: ["plan18-measure"],
    reviews: [],
    ...overrides,
  };
}

/** A flag, on or off in at least one environment. */
const flag = (name: string, on = false): FlagFacts => ({ flag: name, on });

/** A counted proof recorded on a day relative to as-of. */
const proof = (name: string, days: number) => ({
  idea: "1",
  flag: name,
  environment: "local",
  at: at(days),
});

/** The input with nothing in it: the tests give only what they read. */
function inputOf(overrides: Partial<LimitsInput> = {}): LimitsInput {
  return { asOf: at(0), pulls: [], flags: [], proofs: [], ...overrides };
}

describe("flow limits: open pull requests per lane (plan 18, Flow limits)", () => {
  it("counts an open pull request once in each plan18-* lane its linked issues carry, against 2", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [
          pull({
            number: 1,
            issueLabels: ["plan18-measure", "ready-for-agent"],
          }),
          pull({ number: 2, issueLabels: ["plan18-measure"] }),
          pull({ number: 3, issueLabels: ["plan18-write"] }),
        ],
      }),
    );
    expect(limits.lanes).toEqual([
      { lane: "plan18-measure", open: 2, limit: 2, binds: true },
      { lane: "plan18-write", open: 1, limit: 2, binds: false },
    ]);
  });

  it("counts a pull request in the lane its linked issue carries, through the plan18-measure label on that issue (#2167)", () => {
    const limits = flowLimitsOf(
      inputOf({ pulls: [pull({ issueLabels: ["plan18-measure"] })] }),
    );
    expect(limits.lanes).toEqual([
      { lane: "plan18-measure", open: 1, limit: 2, binds: false },
    ]);
  });

  it("leaves out a pull request whose linked issues carry no plan18-* label, and a lane with no open pull request", () => {
    const limits = flowLimitsOf(
      inputOf({ pulls: [pull({ issueLabels: ["ready-for-agent"] })] }),
    );
    expect(limits.lanes).toEqual([]);
  });

  it("does not count a pull request opened after as-of, or closed before it", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [
          pull({ number: 1, createdAt: at(1) }),
          pull({ number: 2, closedAt: at(-1) }),
        ],
      }),
    );
    expect(limits.lanes).toEqual([]);
  });

  it("counts a pull request closed or merged after as-of, since it was open at as-of", () => {
    const limits = flowLimitsOf(
      inputOf({ pulls: [pull({ closedAt: at(2) })] }),
    );
    expect(limits.lanes).toEqual([
      { lane: "plan18-measure", open: 1, limit: 2, binds: false },
    ]);
  });
});

describe("flow limits: approved but unlanded pull requests (plan 18, Flow limits)", () => {
  it("counts an open pull request whose latest review before as-of is APPROVED, against exactly 4", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [
          pull({
            number: 1,
            reviews: [{ state: "APPROVED", submittedAt: at(-1) }],
          }),
          pull({ number: 2, reviews: [] }),
        ],
      }),
    );
    expect(limits.approvedUnlanded).toEqual({
      count: 1,
      limit: 4,
      binds: false,
    });
  });

  it("reads the latest review before as-of, so a later COMMENTED review un-approves it", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [
          pull({
            reviews: [
              { state: "APPROVED", submittedAt: at(-2) },
              { state: "COMMENTED", submittedAt: at(-1) },
            ],
          }),
        ],
      }),
    );
    expect(limits.approvedUnlanded.count).toBe(0);
  });

  it("ignores a review submitted after as-of", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [pull({ reviews: [{ state: "APPROVED", submittedAt: at(1) }] })],
      }),
    );
    expect(limits.approvedUnlanded.count).toBe(0);
  });

  it("binds at the limit: four approved pull requests reach the limit of 4", () => {
    const approved = [1, 2, 3, 4].map((number) =>
      pull({ number, reviews: [{ state: "APPROVED", submittedAt: at(-1) }] }),
    );
    const limits = flowLimitsOf(inputOf({ pulls: approved }));
    expect(limits.approvedUnlanded).toEqual({
      count: 4,
      limit: 4,
      binds: true,
    });
  });

  it("does not count a pull request approved but already merged before as-of", () => {
    const limits = flowLimitsOf(
      inputOf({
        pulls: [
          pull({
            closedAt: at(-1),
            reviews: [{ state: "APPROVED", submittedAt: at(-2) }],
          }),
        ],
      }),
    );
    expect(limits.approvedUnlanded.count).toBe(0);
  });
});

describe("flow limits: proof capacity and dark unproven flags (plan 18, Flow limits)", () => {
  it("prints the provisional limit of 6 when no counted proof falls in the 14 days to as-of, never 0", () => {
    const limits = flowLimitsOf(
      inputOf({
        flags: [flag("alpha"), flag("beta")],
        proofs: [proof("gamma", -20)],
      }),
    );
    expect(limits.provisional).toBe(true);
    expect(limits.proofCapacity).toEqual({ proofsInWindow: 0, perWeek: null });
    expect(limits.darkUnprovenFlags).toEqual({
      count: 2,
      limit: 6,
      binds: false,
      flags: ["alpha", "beta"],
    });
  });

  it("measures capacity as the counted proofs in the 14 days to as-of, divided by 2", () => {
    const limits = flowLimitsOf(
      inputOf({
        proofs: [proof("a", -1), proof("b", -5), proof("c", -13)],
      }),
    );
    expect(limits.provisional).toBe(false);
    expect(limits.proofCapacity).toEqual({ proofsInWindow: 3, perWeek: 1.5 });
  });

  it("sets the dark limit at 1.5 times the weekly capacity", () => {
    const limits = flowLimitsOf(
      inputOf({
        proofs: [
          proof("a", -1),
          proof("b", -2),
          proof("c", -3),
          proof("d", -4),
        ],
      }),
    );
    expect(limits.proofCapacity.perWeek).toBe(2);
    expect(limits.darkUnprovenFlags.limit).toBe(3);
  });

  it("counts a proof inside the window: one recorded exactly 14 days before as-of, and none before it", () => {
    const limits = flowLimitsOf(
      inputOf({
        proofs: [proof("edge", -14), proof("older", -15)],
      }),
    );
    expect(limits.proofCapacity.proofsInWindow).toBe(1);
  });

  it("ignores a proof recorded after as-of for capacity", () => {
    const limits = flowLimitsOf(inputOf({ proofs: [proof("late", 1)] }));
    expect(limits.proofCapacity.proofsInWindow).toBe(0);
  });
});

describe("flow limits: dark unproven flags (plan 18, Flow limits)", () => {
  it("ignores a proof recorded after as-of when proving a flag", () => {
    const limits = flowLimitsOf(
      inputOf({
        flags: [flag("late")],
        proofs: [proof("late", 1)],
      }),
    );
    expect(limits.darkUnprovenFlags.flags).toEqual(["late"]);
  });

  it("counts a flag dark only when it is off in every environment and has no counted proof", () => {
    const limits = flowLimitsOf(
      inputOf({
        flags: [flag("on-somewhere", true), flag("proven-off"), flag("dark")],
        proofs: [proof("proven-off", -2)],
      }),
    );
    expect(limits.darkUnprovenFlags.flags).toEqual(["dark"]);
    expect(limits.darkUnprovenFlags.count).toBe(1);
  });

  it("binds when the dark count reaches the provisional limit of 6", () => {
    const flags = ["a", "b", "c", "d", "e", "f"].map((name) => flag(name));
    const limits = flowLimitsOf(inputOf({ flags }));
    expect(limits.darkUnprovenFlags).toMatchObject({ count: 6, binds: true });
  });

  it("gives the flags sorted by name", () => {
    const limits = flowLimitsOf(
      inputOf({ flags: [flag("zeta"), flag("alpha")] }),
    );
    expect(limits.darkUnprovenFlags.flags).toEqual(["alpha", "zeta"]);
  });
});
