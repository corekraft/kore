import { beforeEach, describe, expect, it, vi } from "vitest";
import { constraintOf } from "./constraint.js";
import {
  constraintSharesOf,
  type ConstraintShares,
} from "./constraint-shares.js";
import { flowLimitsOf, type FlowLimits } from "./flow-limits.js";
import { ownerDecisionWaits } from "./owner-decision-wait.js";
import { prWaitOf, type PrWait, type PrWaitPull } from "./pr-wait.js";
import { proofActivationWaits } from "./proof-activation.js";
import { slotWaits } from "./slot-wait.js";

// Every unit constraintOf reads is stubbed here (ADR 0098): these specs test only how constraintOf hands the PR wait its pull requests and window, and places its figures and its row among the others.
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
const T0 = Date.parse("2026-11-08T00:00:00Z");
const ASOF = new Date(T0 + 10 * HOUR);

const NONE = { count: 0, p50Hours: null, p75Hours: null, p90Hours: null };
const IDLE_PR: PrWait = {
  resolved: [],
  open: [],
  merged: { all: NONE, twoWay: NONE, notTwoWay: NONE },
  openPulls: { count: 0, twoWay: 0, notTwoWay: 0, oldest: null, byAge: [] },
};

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

const pull: PrWaitPull = { number: 9, createdAt: new Date(T0) };

/** The constraint over a window from T0 to as-of, with the given pull requests. */
const constraintWith = (prs?: PrWaitPull[]) =>
  constraintOf({
    events: [],
    proofs: [],
    pulls: [],
    flags: [],
    asOf: ASOF,
    since: new Date(T0),
    ...(prs === undefined ? {} : { prs }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ownerDecisionWaits).mockReturnValue({ resolved: [], open: [] });
  vi.mocked(slotWaits).mockReturnValue({ resolved: [], open: [] });
  vi.mocked(proofActivationWaits).mockReturnValue({ environments: [] });
  vi.mocked(prWaitOf).mockReturnValue(IDLE_PR);
  vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
  vi.mocked(constraintSharesOf).mockReturnValue(SHARES);
});

describe("constraintOf: the PR wait reads the pull requests over its window (#2321)", () => {
  it("hands prWaitOf the pull requests, the window from --since to as-of, and as-of", () => {
    constraintWith([pull]);
    expect(prWaitOf).toHaveBeenCalledWith([pull], [T0, ASOF.getTime()], ASOF);
  });

  it("hands prWaitOf an empty list when no pull request is given", () => {
    constraintWith();
    expect(prWaitOf).toHaveBeenCalledWith([], [T0, ASOF.getTime()], ASOF);
  });
});

describe("constraintOf: the PR wait's figures and its row (#2321)", () => {
  it("returns prWaitOf's figures as the PR wait, and its spans as the row between the slot and the proofs", () => {
    const pr: PrWait = {
      ...IDLE_PR,
      resolved: [[T0, T0 + 2 * HOUR]],
      open: [[T0 + HOUR, T0 + 3 * HOUR]],
    };
    vi.mocked(prWaitOf).mockReturnValue(pr);
    const constraint = constraintWith([pull]);
    expect(constraint.prWait).toBe(pr);
    const row = constraint.rows[2];
    expect(row?.wait).toBe("pr-wait");
    expect(row?.resolved).toEqual([[T0, T0 + 2 * HOUR]]);
    expect(row?.open).toEqual([[T0 + HOUR, T0 + 3 * HOUR]]);
    expect(row?.resolvedSeconds).toBe(7200);
    expect(row?.openSeconds).toBe(7200);
    expect(row?.totalSeconds).toBe(14400);
  });

  it("names the PR wait as the largest when it waited the most", () => {
    vi.mocked(prWaitOf).mockReturnValue({
      ...IDLE_PR,
      resolved: [[T0, T0 + 3 * HOUR]],
    });
    const constraint = constraintWith([pull]);
    expect(constraint.largest?.wait).toBe("pr-wait");
    expect(constraint.largest?.totalSeconds).toBe(3 * 3600);
  });

  it("leaves the PR wait's row idle, and names no largest, when no pull request waited", () => {
    const constraint = constraintWith([]);
    expect(constraint.rows[2]?.totalSeconds).toBe(0);
    expect(constraint.largest).toBeNull();
  });
});
