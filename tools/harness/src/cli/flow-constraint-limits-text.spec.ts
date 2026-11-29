import { describe, expect, it } from "vitest";
import type { FlowLimits } from "../flow/index.js";
import { limitLines } from "./flow-constraint-limits-text.js";

// The lines are formatting only, so the spec reads them from plain limits and stubs nothing.
const EMPTY: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};

describe("flow constraint limit lines: each figure against its limit (#2167)", () => {
  it("prints the heading, the empty lane line, and the approved and dark figures with their limits", () => {
    expect(limitLines(EMPTY)).toEqual([
      "WIP against the flow limits:",
      "Open pull requests per lane: none open against a plan18-* issue",
      "Approved but unlanded pull requests: 0 of 4, below the limit",
      "Dark unproven flags: 0 of 6, below the limit; the limit is the provisional limit: no counted proof in the 14 days to as-of",
    ]);
  });

  it("prints one line per lane, against 2, and says a lane at 2 binds", () => {
    const lines = limitLines({
      ...EMPTY,
      lanes: [
        { lane: "plan18-measure", open: 2, limit: 2, binds: true },
        { lane: "plan18-write", open: 1, limit: 2, binds: false },
      ],
    });
    expect(lines.slice(1, 3)).toEqual([
      "Open pull requests, plan18-measure: 2 of 2, binds",
      "Open pull requests, plan18-write: 1 of 2, below the limit",
    ]);
  });

  it("says approved but unlanded binds at 4", () => {
    const lines = limitLines({
      ...EMPTY,
      approvedUnlanded: { count: 4, limit: 4, binds: true },
    });
    expect(lines).toContain(
      "Approved but unlanded pull requests: 4 of 4, binds",
    );
  });

  it("names the measured limit, 1.5 times the weekly capacity, with the proofs it came from", () => {
    const lines = limitLines({
      ...EMPTY,
      darkUnprovenFlags: { count: 3, limit: 2.25, binds: true, flags: [] },
      proofCapacity: { proofsInWindow: 3, perWeek: 1.5 },
      provisional: false,
    });
    expect(lines.at(-1)).toBe(
      "Dark unproven flags: 3 of 2.25, binds; the limit is 1.5 times the weekly proof capacity of 1.5 (3 counted proofs in 14 days)",
    );
  });

  it("never prints the limit as 0 before a proof is counted: the provisional 6 stands", () => {
    const line = limitLines(EMPTY).at(-1) ?? "";
    expect(line).toContain("of 6,");
    expect(line).not.toContain("of 0");
  });
});
