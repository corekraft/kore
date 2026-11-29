import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { constraintSharesOf } from "./constraint-shares.js";
import { hostPressure, type HostPressure } from "./host-pressure.js";
import {
  mergedChangeSendBacks,
  type SendBacksPerMergedChange,
} from "./merged-send-backs.js";

// The send-back figure and the host pressure are units of their own (ADR 0098): each is stubbed here, so these specs test only how the shares hand them their inputs and return their figures.
vi.mock("./merged-send-backs.js", () => ({ mergedChangeSendBacks: vi.fn() }));
vi.mock("./host-pressure.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./host-pressure.js")>()),
  hostPressure: vi.fn(),
}));

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");
const ASOF = new Date(T0 + 10 * HOUR);
const WINDOW: [number, number] = [T0, T0 + 4 * HOUR];

const SHARE: SendBacksPerMergedChange = {
  trailingDays: 7,
  minMergedChanges: 5,
  current: { status: "ok", sendBacks: 78, merged: 346, perMerged: 0.2254 },
  trailingAverage: {
    status: "insufficient merged changes",
    merged: 2,
    needed: 5,
  },
};

const HOST: HostPressure = { trailingDays: 7, samples: 0, levels: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mergedChangeSendBacks).mockReturnValue(SHARE);
  vi.mocked(hostPressure).mockReturnValue(HOST);
});

describe("constraintSharesOf: the send-back share reads the window and the cost settings (#2169)", () => {
  it("hands mergedChangeSendBacks the events, the window, as-of and the cost settings", () => {
    const events: LedgerEvent[] = [];
    constraintSharesOf(events, WINDOW, ASOF, { minMergedChanges: 3 });
    expect(mergedChangeSendBacks).toHaveBeenCalledWith(events, WINDOW, {
      asOf: ASOF,
      cost: { minMergedChanges: 3 },
    });
  });

  it("leaves the cost settings out when none are given, so the default minimum applies", () => {
    const events: LedgerEvent[] = [];
    constraintSharesOf(events, WINDOW, ASOF);
    expect(mergedChangeSendBacks).toHaveBeenCalledWith(events, WINDOW, {
      asOf: ASOF,
    });
  });
});

describe("constraintSharesOf: the host pressure reads the window and the report's 7 trailing days (#2169)", () => {
  it("hands hostPressure the events, the window, the 7 trailing days and as-of", () => {
    const events: LedgerEvent[] = [];
    constraintSharesOf(events, WINDOW, ASOF);
    expect(hostPressure).toHaveBeenCalledWith(events, WINDOW, {
      trailingDays: 7,
      asOf: ASOF,
    });
  });
});

describe("constraintSharesOf: returns the two figures as the units give them (#2169)", () => {
  it("returns the send-back figure and the host pressure, unchanged", () => {
    expect(constraintSharesOf([], WINDOW, ASOF)).toEqual({
      sendBacksPerMergedChange: SHARE,
      hostPressure: HOST,
    });
  });
});
