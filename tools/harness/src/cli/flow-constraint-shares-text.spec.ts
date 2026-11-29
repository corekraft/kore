import { describe, expect, it, vi } from "vitest";
import type { ConstraintShares, HostPressure } from "../flow/index.js";
import { sendBacksPerMergedChangeLine } from "./flow-lines.js";
import { shareLines } from "./flow-constraint-shares-text.js";

// The send-back line is the flow report's own formatter, a unit of its own (ADR 0098): it is stubbed here, so these specs test only how the shares' lines are laid out.
vi.mock("./flow-lines.js", () => ({
  sendBacksPerMergedChangeLine: vi.fn(() => "SEND-BACK LINE"),
}));

const NOT_READ = {
  status: "insufficient merged changes",
  merged: 0,
  needed: 5,
} as const;

const shares = (hostPressure: HostPressure): ConstraintShares => ({
  sendBacksPerMergedChange: {
    trailingDays: 7,
    minMergedChanges: 5,
    current: NOT_READ,
    trailingAverage: NOT_READ,
  },
  hostPressure,
});

const NO_SAMPLES: HostPressure = { trailingDays: 7, samples: 0, levels: [] };

describe("flow constraint shares text: the send-back share is the report's line (#2169)", () => {
  it("prints the send-back share through the report's own line, first", () => {
    const value = shares(NO_SAMPLES);
    expect(shareLines(value)[0]).toBe("SEND-BACK LINE");
    expect(sendBacksPerMergedChangeLine).toHaveBeenCalledWith(
      value.sendBacksPerMergedChange,
    );
  });
});

describe("flow constraint shares text: the host load against sessions (#2169)", () => {
  it("says no host-sample is in the range, and prints no zero load, when the window has none", () => {
    expect(shareLines(shares(NO_SAMPLES)).slice(1)).toEqual([
      "Host load against sessions: no host-sample in this range",
    ]);
  });

  it("prints each session level's median and peak load, two places at most, and flags a level whose load worsened", () => {
    const lines = shareLines(
      shares({
        trailingDays: 7,
        samples: 5,
        levels: [
          {
            sessions: 2,
            platform: true,
            samples: 3,
            swap: {
              median: null,
              peak: null,
              baseline: {
                status: "insufficient history",
                samples: 0,
                needed: 3,
              },
            },
            load: {
              median: 3.456,
              peak: 8.36,
              baseline: {
                status: "ok",
                samples: 4,
                median: 2,
                spread: 0.5,
                worsened: true,
              },
            },
          },
          {
            sessions: 3,
            platform: false,
            samples: 2,
            swap: {
              median: null,
              peak: null,
              baseline: {
                status: "insufficient history",
                samples: 0,
                needed: 3,
              },
            },
            load: {
              median: null,
              peak: null,
              baseline: {
                status: "insufficient history",
                samples: 0,
                needed: 3,
              },
            },
          },
        ],
      }),
    );
    expect(lines.slice(1)).toEqual([
      "Host load against sessions: 5 samples; flagged when above the median of the 7 days before by more than their spread",
      "  2 sessions, platform up: 3 samples, load median 3.46 peak 8.36 (worsened)",
      "  3 sessions, loop only: 2 samples, load median n/a peak n/a",
    ]);
  });
});
