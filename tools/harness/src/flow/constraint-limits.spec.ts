import { beforeEach, describe, expect, it, vi } from "vitest";
import { constraintOf } from "./constraint.js";
import {
  flowLimitsOf,
  wipGroupsOf,
  type FlowLimits,
  type WipGroups,
} from "./flow-limits.js";
import type { OwnerDecisionWait } from "./owner-decision-wait.js";
import { ownerDecisionWaits } from "./owner-decision-wait.js";
import {
  proofActivationWaits,
  type ProofActivationWaits,
  type ProofStart,
} from "./proof-activation.js";
import { prWaitOf, type PrWait } from "./pr-wait.js";
import type { SlotWaits } from "./slot-wait.js";
import { slotWaits } from "./slot-wait.js";

// The waits, the flow limits, the WIP groups and the send-back share and host load are units of their own (ADR 0098): each is stubbed here, so these specs test only how constraintOf carries the limits and the groups beside the waits.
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

/** A counted proof recorded at a time in milliseconds: the limits read its time and flag only. */
function proofAt(ms: number): ProofStart {
  return { idea: "12", flag: "flag", environment: "local", at: new Date(ms) };
}

const LIMITS: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};

const WIP: WipGroups = {
  products: [
    {
      group: "product-factory",
      basis: "product",
      open: 1,
      limit: 2,
      binds: false,
    },
  ],
  stages: [
    { stage: "decision", open: 0 },
    { stage: "contract", open: 0 },
    { stage: "implementation", open: 1 },
    { stage: "live proof", open: 0 },
    { stage: "activation", open: 0 },
  ],
  unstaged: 0,
};

/** Stubs the three waits and the PR wait; each one is idle unless a test gives it spans. */
function stubWaits({
  owner = { resolved: [], open: [] },
  slot = { resolved: [], open: [] },
  proof = { environments: [] },
}: {
  owner?: OwnerDecisionWait;
  slot?: SlotWaits;
  proof?: ProofActivationWaits;
} = {}) {
  vi.mocked(ownerDecisionWaits).mockReturnValue(owner);
  vi.mocked(slotWaits).mockReturnValue(slot);
  vi.mocked(proofActivationWaits).mockReturnValue(proof);
  // The PR wait is idle here: nothing merged or open, so its row waits zero seconds.
  const none = { count: 0, p50Hours: null, p75Hours: null, p90Hours: null };
  const idle: PrWait = {
    resolved: [],
    open: [],
    merged: { all: none, twoWay: none, notTwoWay: none },
    openPulls: { count: 0, twoWay: 0, notTwoWay: 0, oldest: null, byAge: [] },
  };
  vi.mocked(prWaitOf).mockReturnValue(idle);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("constraintOf: the flow limits beside the waits (#2167)", () => {
  it("hands flowLimitsOf the pull requests, the flags, the counted proofs and as-of", () => {
    stubWaits();
    vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
    const pulls = [
      {
        number: 9,
        createdAt: new Date(T0),
        issueLabels: ["plan18-measure"],
        reviews: [],
      },
    ];
    const flags = [{ flag: "gamma", on: false }];
    const proofs = [proofAt(T0)];
    constraintOf({
      events: [],
      proofs,
      pulls,
      flags,
      asOf: ASOF,
    });
    expect(flowLimitsOf).toHaveBeenCalledWith({
      asOf: ASOF,
      pulls,
      flags,
      proofs,
    });
  });

  it("returns flowLimitsOf's figures as limits, beside the waits", () => {
    stubWaits();
    vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
    const constraint = constraintOf({
      events: [],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
    });
    expect(constraint.limits).toBe(LIMITS);
    expect(constraint.rows).toHaveLength(3);
  });
});

describe("constraintOf: the WIP per product and shape stage beside the limits (#2171)", () => {
  it("hands wipGroupsOf the pull requests and as-of, and returns its groups beside the limits", () => {
    stubWaits();
    vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
    vi.mocked(wipGroupsOf).mockReturnValue(WIP);
    const pulls = [
      {
        number: 9,
        createdAt: new Date(T0),
        issueLabels: ["product-factory", "shape:impl"],
        reviews: [],
      },
    ];
    const constraint = constraintOf({
      events: [],
      proofs: [],
      pulls,
      flags: [],
      asOf: ASOF,
    });
    expect(wipGroupsOf).toHaveBeenCalledWith({ asOf: ASOF, pulls });
    expect(constraint.wip).toBe(WIP);
    expect(constraint.limits).toBe(LIMITS);
  });
});
