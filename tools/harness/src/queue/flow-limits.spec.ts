import { describe, expect, it } from "vitest";
import type { FlowLimits } from "../flow/index.js";
import {
  UNBLOCKING_ADVICE,
  flowLimitLines,
  flowLimitRows,
  type FlowLimitReport,
} from "./flow-limits.js";

// The flow limits lanes-ready reports (#2228). Pure: the figures come in as flow's FlowLimits, so these specs
// build them by hand and check what the report says under, at and over each limit. The line specs build the
// report by hand too (ADR 0098: one unit alone), so they do not run flowLimitRows.

/** A flow limits value with every figure under its limit, unless a test overrides it. */
function limitsOf(overrides: Partial<FlowLimits> = {}): FlowLimits {
  return {
    lanes: [],
    approvedUnlanded: { count: 1, limit: 4, binds: false },
    darkUnprovenFlags: {
      count: 2,
      limit: 6,
      binds: false,
      flags: ["app-flags"],
    },
    proofCapacity: { proofsInWindow: 0, perWeek: null },
    provisional: true,
    ...overrides,
  };
}

const row = (report: FlowLimitReport, name: string) =>
  report.rows.find((candidate) => candidate.name === name);

describe("queue flow limits: each figure under, at or over its limit", () => {
  it("reads a lane with fewer open pull requests than its limit as under", () => {
    const report = flowLimitRows(
      limitsOf({
        lanes: [{ lane: "plan18-graph", open: 1, limit: 2, binds: false }],
      }),
    );
    expect(row(report, "Open pull requests, plan18-graph")).toEqual({
      name: "Open pull requests, plan18-graph",
      count: 1,
      limit: 2,
      position: "under",
    });
    expect(report.atLimit).toBe(false);
  });

  it("reads a lane at its limit as at, and so at a limit", () => {
    const report = flowLimitRows(
      limitsOf({
        lanes: [{ lane: "plan18-graph", open: 2, limit: 2, binds: true }],
      }),
    );
    expect(row(report, "Open pull requests, plan18-graph")?.position).toBe(
      "at",
    );
    expect(report.atLimit).toBe(true);
  });

  it("reads a lane over its limit as over, and so at a limit", () => {
    const report = flowLimitRows(
      limitsOf({
        lanes: [{ lane: "plan18-graph", open: 3, limit: 2, binds: true }],
      }),
    );
    expect(row(report, "Open pull requests, plan18-graph")?.position).toBe(
      "over",
    );
    expect(report.atLimit).toBe(true);
  });
});

describe("queue flow limits: the approved and dark figures under, at and over", () => {
  it("reads approved but unlanded pull requests against their limit of 4 at each position", () => {
    const under = flowLimitRows(
      limitsOf({
        approvedUnlanded: { count: 3, limit: 4, binds: false },
      }),
    );
    const at = flowLimitRows(
      limitsOf({
        approvedUnlanded: { count: 4, limit: 4, binds: true },
      }),
    );
    const over = flowLimitRows(
      limitsOf({
        approvedUnlanded: { count: 5, limit: 4, binds: true },
      }),
    );
    expect(row(under, "Approved but unlanded pull requests")?.position).toBe(
      "under",
    );
    expect(row(at, "Approved but unlanded pull requests")?.position).toBe("at");
    expect(row(over, "Approved but unlanded pull requests")?.position).toBe(
      "over",
    );
  });

  it("reads a fractional dark limit: 2.25 with 2 flags is under, 3 is over, never at", () => {
    const measured = (count: number) =>
      flowLimitRows(
        limitsOf({
          darkUnprovenFlags: {
            count,
            limit: 2.25,
            binds: count >= 2.25,
            flags: [],
          },
          proofCapacity: { proofsInWindow: 4, perWeek: 1.5 },
          provisional: false,
        }),
      );
    expect(row(measured(2), "Dark unproven flags")?.position).toBe("under");
    expect(row(measured(3), "Dark unproven flags")?.position).toBe("over");
    expect(measured(2).atLimit).toBe(false);
    expect(measured(3).atLimit).toBe(true);
  });
});

/** A report with the approved and dark figures under, and no lane open. */
const UNDER_REPORT: FlowLimitReport = {
  rows: [
    {
      name: "Approved but unlanded pull requests",
      count: 1,
      limit: 4,
      position: "under",
    },
    {
      name: "Dark unproven flags",
      count: 2,
      limit: 6,
      position: "under",
      basis:
        "the limit is provisional (no counted proof in the 14 days to as-of)",
    },
  ],
  laneCount: 0,
  atLimit: false,
};

describe("queue flow limits: the unblocking advice appears only at a limit", () => {
  it("prints no advice when every figure is under its limit", () => {
    const lines = flowLimitLines(UNDER_REPORT);
    expect(lines).not.toContain(UNBLOCKING_ADVICE);
    expect(lines[0]).toBe("Flow limits (audit: reported, never refused):");
  });

  it("prints the advice once, after the figures, when a lane is at its limit", () => {
    const report: FlowLimitReport = {
      rows: [
        {
          name: "Open pull requests, plan18-graph",
          count: 2,
          limit: 2,
          position: "at",
        },
        ...UNDER_REPORT.rows,
      ],
      laneCount: 1,
      atLimit: true,
    };
    const lines = flowLimitLines(report);
    expect(lines.filter((line) => line === UNBLOCKING_ADVICE)).toHaveLength(1);
    expect(lines.at(-1)).toBe(UNBLOCKING_ADVICE);
  });

  it("prints the advice when only the dark limit is at its limit", () => {
    const report: FlowLimitReport = {
      rows: [
        UNDER_REPORT.rows[0]!,
        {
          name: "Dark unproven flags",
          count: 6,
          limit: 6,
          position: "at",
          basis:
            "the limit is provisional (no counted proof in the 14 days to as-of)",
        },
      ],
      laneCount: 0,
      atLimit: true,
    };
    expect(flowLimitLines(report)).toContain(UNBLOCKING_ADVICE);
  });

  it("names the advice's three actions: rehearsing proofs, merging main in, reviewing", () => {
    expect(UNBLOCKING_ADVICE).toContain("rehearsing proofs");
    expect(UNBLOCKING_ADVICE).toContain("merging main in");
    expect(UNBLOCKING_ADVICE).toContain("reviewing");
  });
});

describe("queue flow limits: the lines name each figure's position", () => {
  it("prints each figure as count of limit and its position", () => {
    const report: FlowLimitReport = {
      rows: [
        {
          name: "Open pull requests, plan18-graph",
          count: 2,
          limit: 2,
          position: "at",
        },
        {
          name: "Approved but unlanded pull requests",
          count: 1,
          limit: 4,
          position: "under",
        },
      ],
      laneCount: 1,
      atLimit: true,
    };
    const lines = flowLimitLines(report);
    expect(lines).toContain(
      "Open pull requests, plan18-graph: 2 of 2, at the limit",
    );
    expect(lines).toContain(
      "Approved but unlanded pull requests: 1 of 4, under the limit",
    );
  });

  it("says the dark limit is provisional when no counted proof falls in the window", () => {
    const lines = flowLimitLines(UNDER_REPORT);
    expect(lines.find((line) => line.startsWith("Dark unproven flags"))).toBe(
      "Dark unproven flags: 2 of 6, under the limit; the limit is provisional (no counted proof in the 14 days to as-of)",
    );
  });

  it("names the measured basis when the dark limit comes from the proof capacity", () => {
    const report: FlowLimitReport = {
      rows: [
        {
          name: "Dark unproven flags",
          count: 2,
          limit: 2.25,
          position: "under",
          basis:
            "the limit is 1.5 times the weekly proof capacity of 1.5 (4 counted proofs in 14 days)",
        },
      ],
      laneCount: 0,
      atLimit: false,
    };
    expect(flowLimitLines(report)).toContain(
      "Dark unproven flags: 2 of 2.25, under the limit; the limit is 1.5 times the weekly proof capacity of 1.5 (4 counted proofs in 14 days)",
    );
  });

  it("prints a line saying no lane has an open pull request when none is open", () => {
    expect(flowLimitLines(UNDER_REPORT)).toContain(
      "Open pull requests per lane: none open against a plan18-* issue",
    );
  });

  it("prints the enforce heading when the rule is enforced", () => {
    expect(flowLimitLines(UNDER_REPORT, "enforce")[0]).toBe(
      "Flow limits (enforce: a figure at or over its limit fails the run):",
    );
  });
});
