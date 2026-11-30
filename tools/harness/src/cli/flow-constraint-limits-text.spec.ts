import { describe, expect, it } from "vitest";
import type { FlowLimits, WipGroups } from "../flow/index.js";
import { limitLines } from "./flow-constraint-limits-text.js";

// The lines are formatting only, so the spec reads them from plain limits and groups and stubs nothing.
const EMPTY: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 0, limit: 6, binds: false, flags: [] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};

const NO_WIP: WipGroups = {
  products: [],
  stages: [
    { stage: "decision", open: 0 },
    { stage: "contract", open: 0 },
    { stage: "implementation", open: 0 },
    { stage: "live proof", open: 0 },
    { stage: "activation", open: 0 },
  ],
  unstaged: 0,
};

describe("flow constraint limit lines: WIP per product and stage, and each figure against its limit (#2167; #2171)", () => {
  it("prints the heading, the empty product line, the stage line, and the approved and dark figures with their limits", () => {
    expect(limitLines(EMPTY, NO_WIP)).toEqual([
      "WIP against the flow limits:",
      "Open pull requests per product: none open against a product-* or plan18-* label",
      "Open pull requests per shape stage: decision 0, contract 0, implementation 0, live proof 0, activation 0; no shape stage 0",
      "Approved but unlanded pull requests: 0 of 4, below the limit",
      "Dark unproven flags: 0 of 6, below the limit; the limit is the provisional limit: no counted proof in the 14 days to as-of",
    ]);
  });

  it("prints one line per product against 2, says a product at 2 binds, and names a lane fallback as one with no product label", () => {
    const lines = limitLines(EMPTY, {
      ...NO_WIP,
      products: [
        {
          group: "product-factory",
          basis: "product",
          open: 2,
          limit: 2,
          binds: true,
        },
        {
          group: "plan18-measure",
          basis: "lane",
          open: 1,
          limit: 2,
          binds: false,
        },
      ],
    });
    expect(lines.slice(1, 3)).toEqual([
      "Open pull requests, product-factory: 2 of 2, binds",
      "Open pull requests, plan18-measure (no product label): 1 of 2, below the limit",
    ]);
  });

  it("prints the open pull requests of each shape stage in ADR 0192's order, then those in no stage", () => {
    const lines = limitLines(EMPTY, {
      products: [],
      stages: [
        { stage: "decision", open: 1 },
        { stage: "contract", open: 0 },
        { stage: "implementation", open: 2 },
        { stage: "live proof", open: 0 },
        { stage: "activation", open: 3 },
      ],
      unstaged: 4,
    });
    expect(lines[2]).toBe(
      "Open pull requests per shape stage: decision 1, contract 0, implementation 2, live proof 0, activation 3; no shape stage 4",
    );
  });

  it("prints no lane figure once the products replace the lanes", () => {
    const lines = limitLines(
      {
        ...EMPTY,
        lanes: [{ lane: "plan18-write", open: 2, limit: 2, binds: true }],
      },
      NO_WIP,
    );
    expect(lines.join("\n")).not.toContain("plan18-write");
  });
});

describe("flow constraint limit lines: the approved and dark figures against their limits (#2167)", () => {
  it("says approved but unlanded binds at 4", () => {
    const lines = limitLines(
      {
        ...EMPTY,
        approvedUnlanded: { count: 4, limit: 4, binds: true },
      },
      NO_WIP,
    );
    expect(lines).toContain(
      "Approved but unlanded pull requests: 4 of 4, binds",
    );
  });

  it("names the measured limit, 1.5 times the weekly capacity, with the proofs it came from", () => {
    const lines = limitLines(
      {
        ...EMPTY,
        darkUnprovenFlags: { count: 3, limit: 2.25, binds: true, flags: [] },
        proofCapacity: { proofsInWindow: 3, perWeek: 1.5 },
        provisional: false,
      },
      NO_WIP,
    );
    expect(lines.at(-1)).toBe(
      "Dark unproven flags: 3 of 2.25, binds; the limit is 1.5 times the weekly proof capacity of 1.5 (3 counted proofs in 14 days)",
    );
  });

  it("never prints the limit as 0 before a proof is counted: the provisional 6 stands", () => {
    const line = limitLines(EMPTY, NO_WIP).at(-1) ?? "";
    expect(line).toContain("of 6,");
    expect(line).not.toContain("of 0");
  });
});
