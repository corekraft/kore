import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { constraintOf } from "./constraint.js";
import { flowLimitsOf, type FlowLimits } from "./flow-limits.js";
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

// The waits, the flow limits and the send-back share and host load are units of their own (ADR 0098): each is stubbed here, so these specs test only how constraintOf combines them.
vi.mock("./owner-decision-wait.js", () => ({ ownerDecisionWaits: vi.fn() }));
vi.mock("./slot-wait.js", () => ({ slotWaits: vi.fn() }));
vi.mock("./pr-wait.js", () => ({ prWaitOf: vi.fn() }));
vi.mock("./proof-activation.js", () => ({ proofActivationWaits: vi.fn() }));
vi.mock("./flow-limits.js", () => ({ flowLimitsOf: vi.fn() }));
vi.mock("./constraint-shares.js", () => ({ constraintSharesOf: vi.fn() }));

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");
const ASOF = new Date(T0 + 10 * HOUR);

/** An issue event at a time in milliseconds: the window reads its time and nothing else. */
function eventAt(ms: number): LedgerEvent {
  const occurredAt = new Date(ms).toISOString();
  return {
    schema: 1,
    id: `issue.ready:8:${ms}`,
    source: "github",
    kind: "issue.ready",
    occurredAt,
    recordedAt: occurredAt,
    number: 8,
  } as LedgerEvent;
}

/** A proof recorded at a time in milliseconds: the window reads its time and nothing else. */
function proofAt(ms: number): ProofStart {
  return { idea: "12", flag: "flag", environment: "local", at: new Date(ms) };
}

/** Stubs the three waits; each one returns the spans the test gives it, and none by default. */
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

describe("constraintOf: combines the three waits and names the largest (#2166)", () => {
  it("names the owner decision wait when it is the largest of the three", () => {
    stubWaits({
      owner: { resolved: [[T0, T0 + 5 * HOUR]], open: [] },
      slot: { resolved: [[T0 + HOUR, T0 + 2 * HOUR]], open: [] },
      proof: {
        environments: [
          {
            environment: "local",
            resolved: [],
            open: [[T0 + HOUR, T0 + 2 * HOUR]],
          },
        ],
      },
    });
    const constraint = constraintOf({
      events: [eventAt(T0)],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0),
    });
    expect(constraint.largest?.wait).toBe("owner-decision");
    expect(constraint.largest?.totalSeconds).toBe(5 * 3600);
    expect(constraint.rows.map((row) => row.totalSeconds)).toEqual([
      5 * 3600,
      3600,
      0,
      3600,
    ]);
  });

  it("keeps each wait's resolved spans apart from its open spans", () => {
    stubWaits({
      owner: {
        resolved: [[T0 + HOUR, T0 + 2 * HOUR]],
        open: [[T0, T0 + 3 * HOUR]],
      },
    });
    const constraint = constraintOf({
      events: [eventAt(T0)],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: new Date(T0 + 3 * HOUR),
      since: new Date(T0),
    });
    const [owner] = constraint.rows;
    expect(owner?.wait).toBe("owner-decision");
    expect(owner?.resolved).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
    expect(owner?.open).toEqual([[T0, T0 + 3 * HOUR]]);
    expect(owner?.resolvedSeconds).toBe(3600);
    expect(owner?.openSeconds).toBe(3 * 3600);
    expect(owner?.totalSeconds).toBe(4 * 3600);
  });
});

describe("constraintOf: the largest wait (#2166)", () => {
  it("keeps the earlier row when two waits tie", () => {
    stubWaits({
      owner: { resolved: [[T0, T0 + HOUR]], open: [] },
      slot: { resolved: [], open: [[T0, T0 + HOUR]] },
    });
    const constraint = constraintOf({
      events: [eventAt(T0)],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0),
    });
    expect(constraint.largest?.wait).toBe("owner-decision");
  });

  it("names no largest wait when nothing waited in the range", () => {
    stubWaits();
    const constraint = constraintOf({
      events: [],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
    });
    expect(constraint.largest).toBeNull();
    expect(constraint.rows.map((row) => row.totalSeconds)).toEqual([0, 0, 0]);
    expect(constraint.window).toEqual([ASOF.getTime(), ASOF.getTime()]);
  });
});

describe("constraintOf: the window, and what each wait is asked for (#2166)", () => {
  it("hands each wait the window and reads its open spans up to the window's end", () => {
    stubWaits();
    const events = [eventAt(T0)];
    const asOf = new Date(T0 + 4 * HOUR);
    constraintOf({
      events,
      proofs: [],
      pulls: [],
      flags: [],
      asOf,
      since: new Date(T0),
    });
    const window = [T0, T0 + 4 * HOUR];
    expect(ownerDecisionWaits).toHaveBeenCalledWith(
      events,
      window,
      new Date(T0 + 4 * HOUR),
    );
    expect(slotWaits).toHaveBeenCalledWith(events, new Date(T0 + 4 * HOUR));
    expect(proofActivationWaits).toHaveBeenCalledWith(
      [],
      events,
      window,
      new Date(T0 + 4 * HOUR),
    );
  });

  it("takes the window from --since to --until, and clips every wait's spans to its start", () => {
    stubWaits({
      owner: {
        resolved: [[T0, T0 + HOUR / 2]],
        open: [[T0, T0 + 2 * HOUR]],
      },
      slot: { resolved: [[T0, T0 + 2 * HOUR]], open: [] },
    });
    const constraint = constraintOf({
      events: [eventAt(T0)],
      proofs: [],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0 + HOUR),
      until: new Date(T0 + 2 * HOUR),
    });
    expect(constraint.window).toEqual([T0 + HOUR, T0 + 2 * HOUR]);
    const [owner, slot] = constraint.rows;
    expect(owner?.resolved).toEqual([]);
    expect(owner?.open).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
    expect(slot?.resolved).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
    expect(slot?.open).toEqual([]);
  });

  it("starts the window at the earliest recorded time when --since is absent", () => {
    stubWaits();
    const constraint = constraintOf({
      events: [eventAt(T0 + HOUR)],
      proofs: [proofAt(T0)],
      pulls: [],
      flags: [],
      asOf: ASOF,
    });
    expect(constraint.window).toEqual([T0, ASOF.getTime()]);
  });
});

describe("constraintOf: proof waits per environment (#2166)", () => {
  it("keeps each environment's proof wait apart, so local and kore-vps are never summed", () => {
    stubWaits({
      proof: {
        environments: [
          {
            environment: "kore-vps",
            resolved: [],
            open: [[T0 + HOUR, T0 + 10 * HOUR]],
          },
          {
            environment: "local",
            resolved: [],
            open: [[T0, T0 + 2 * HOUR]],
          },
        ],
      },
    });
    const constraint = constraintOf({
      events: [eventAt(T0)],
      proofs: [proofAt(T0)],
      pulls: [],
      flags: [],
      asOf: ASOF,
      since: new Date(T0),
    });
    const proofRows = constraint.rows.filter(
      (row) => row.wait === "proof-activation",
    );
    expect(proofRows.map((row) => row.environment)).toEqual([
      "kore-vps",
      "local",
    ]);
    expect(proofRows.map((row) => row.totalSeconds)).toEqual([
      9 * 3600,
      2 * 3600,
    ]);
    expect(constraint.largest?.environment).toBe("kore-vps");
  });
});

describe("constraintOf: the flow limits beside the waits (#2167)", () => {
  const LIMITS: FlowLimits = {
    lanes: [],
    approvedUnlanded: { count: 0, limit: 4, binds: false },
    darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
    proofCapacity: { proofsInWindow: 0, perWeek: null },
    provisional: true,
  };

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
