import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { constraintOf } from "./constraint.js";
import {
  constraintSharesOf,
  type ConstraintShares,
} from "./constraint-shares.js";
import { flowLimitsOf, type FlowLimits } from "./flow-limits.js";
import { ownerDecisionWaits } from "./owner-decision-wait.js";
import { prWaitOf, type PrWait } from "./pr-wait.js";
import { proofActivationWaits } from "./proof-activation.js";
import { slotWaits } from "./slot-wait.js";

// Every unit constraintOf reads is stubbed here (ADR 0098): these specs test only how constraintOf hands the send-back share and the host load their inputs, and returns their figures beside the waits and the limits.
vi.mock("./owner-decision-wait.js", () => ({ ownerDecisionWaits: vi.fn() }));
vi.mock("./slot-wait.js", () => ({ slotWaits: vi.fn() }));
vi.mock("./pr-wait.js", () => ({ prWaitOf: vi.fn() }));
vi.mock("./proof-activation.js", () => ({ proofActivationWaits: vi.fn() }));
vi.mock("./flow-limits.js", () => ({
  flowLimitsOf: vi.fn(),
  wipGroupsOf: vi.fn(),
}));
vi.mock("./constraint-shares.js", () => ({ constraintSharesOf: vi.fn() }));

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");
const ASOF = new Date(T0 + 10 * HOUR);

const LIMITS: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};

const NOT_READ = {
  status: "insufficient merged changes",
  merged: 0,
  needed: 5,
} as const;

const SHARES: ConstraintShares = {
  sendBacksPerMergedChange: {
    trailingDays: 7,
    minMergedChanges: 5,
    current: NOT_READ,
    trailingAverage: NOT_READ,
  },
  hostPressure: { trailingDays: 7, samples: 0, levels: [] },
};

/** Hours figures with no pull request in them. */
const NOT_READ_HOURS = {
  count: 0,
  p50Hours: null,
  p75Hours: null,
  p90Hours: null,
};

/** A PR wait with nothing merged or open in it. */
const IDLE_PR: PrWait = {
  resolved: [],
  open: [],
  merged: {
    all: NOT_READ_HOURS,
    twoWay: NOT_READ_HOURS,
    notTwoWay: NOT_READ_HOURS,
  },
  openPulls: { count: 0, twoWay: 0, notTwoWay: 0, oldest: null, byAge: [] },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ownerDecisionWaits).mockReturnValue({ resolved: [], open: [] });
  vi.mocked(slotWaits).mockReturnValue({ resolved: [], open: [] });
  vi.mocked(proofActivationWaits).mockReturnValue({ environments: [] });
  vi.mocked(prWaitOf).mockReturnValue(IDLE_PR);
  vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
  vi.mocked(constraintSharesOf).mockReturnValue(SHARES);
});

describe("constraintOf: the send-back share and the host load are read over its window (#2169)", () => {
  it("hands constraintSharesOf the events, the window, as-of and the cost settings", () => {
    const events: LedgerEvent[] = [];
    const cost = { minMergedChanges: 3 };
    constraintOf({
      events,
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0),
      cost,
    });
    expect(constraintSharesOf).toHaveBeenCalledWith(
      events,
      [T0, ASOF.getTime()],
      ASOF,
      cost,
    );
  });

  it("returns the send-back figure and the host pressure beside the waits and the limits", () => {
    const constraint = constraintOf({
      events: [],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0),
    });
    expect(constraint.sendBacksPerMergedChange).toBe(
      SHARES.sendBacksPerMergedChange,
    );
    expect(constraint.hostPressure).toBe(SHARES.hostPressure);
    expect(constraint.limits).toBe(LIMITS);
    expect(constraint.rows).toHaveLength(3);
  });
});
