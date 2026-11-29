import { describe, expect, it } from "vitest";
import { buildWorkGraph, type IssueInput } from "./graph.js";
import { issue } from "./graph-support.js";
import {
  GraphMeasureError,
  compareMeasures,
  gateOf,
  measureOf,
  parseMeasureRecord,
  type GraphMeasure,
} from "./graph-measure.js";

// The trial measurement (ADR 0192, plan 18 Step 3): chain depth, parallel ready items and live gates
// of a work graph, the 2-of-3 gate, and the record --json writes and --baseline reads back. Each
// fixture is a real graph built from its issues, so the rules the numbers read are the real ones.

const measured = (issues: IssueInput[]): GraphMeasure =>
  measureOf(buildWorkGraph(issues), issues);

const at = (
  depth: number | null,
  parallel: number,
  liveGates: number,
): GraphMeasure => ({
  depth,
  parallel,
  liveGates,
  criticalPath: [],
  parallelItems: [],
  liveGateItems: [],
});

const impl = (number: number, options: Partial<IssueInput> = {}) =>
  issue({ number, labels: ["shape:impl"], ...options });

describe("measureOf: chain depth is the critical path's ticket count", () => {
  it("counts the tickets of the longest open chain, and names them in order", () => {
    const measure = measured([
      impl(1),
      impl(2, { blockedBy: [1] }),
      impl(3, { blockedBy: [2] }),
      impl(4, { blockedBy: [3] }),
      impl(5),
    ]);
    expect(measure.depth).toBe(4);
    expect(measure.criticalPath).toEqual([1, 2, 3, 4]);
  });

  it("ignores a closed ticket in the chain, since it is not open", () => {
    const measure = measured([
      impl(1, { state: "closed" }),
      impl(2, { blockedBy: [1] }),
      impl(3, { blockedBy: [2] }),
    ]);
    expect(measure.depth).toBe(2);
    expect(measure.criticalPath).toEqual([2, 3]);
  });

  it("has no depth, not zero, while the open tickets hold a loop", () => {
    const measure = measured([
      impl(1, { blockedBy: [2] }),
      impl(2, { blockedBy: [1] }),
    ]);
    expect(measure.depth).toBeNull();
    expect(measure.criticalPath).toEqual([]);
  });
});

describe("measureOf: parallel items are open, unblocked, unassigned contracts and implementations", () => {
  it("counts each open unblocked unassigned contract and implementation, and no other", () => {
    const measure = measured([
      impl(10),
      issue({ number: 11, labels: ["shape:contract"] }),
      issue({ number: 12, labels: ["shape:decision"] }),
      issue({ number: 13, labels: ["shape:live-proof"] }),
      impl(14, { assignees: ["junners"] }),
      impl(15, { blockedBy: [10] }),
      impl(16, { blockedBy: [20] }),
      impl(17, { blockedBy: [10], labels: ["shape:impl", "edge:hot-file"] }),
      impl(18, { state: "closed" }),
      issue({ number: 19 }),
      impl(20, { state: "closed" }),
    ]);
    expect(measure.parallelItems).toEqual([10, 11, 16, 17]);
    expect(measure.parallel).toBe(4);
  });

  it("holds back an implementation with an open decision as a blocker, and a decision is never a parallel item", () => {
    const measure = measured([
      issue({ number: 21, labels: ["shape:decision"] }),
      impl(22, { blockedBy: [21] }),
    ]);
    expect(measure.parallelItems).toEqual([]);
    expect(measure.parallel).toBe(0);
  });
});

describe("measureOf: live gates are the live-proof and owner-action tickets on the critical path", () => {
  it("counts the live proofs and owner actions the chain passes through, and no other ticket", () => {
    const measure = measured([
      impl(1),
      issue({
        number: 2,
        labels: ["shape:decision", "ready-for-human"],
        blockedBy: [1],
      }),
      issue({ number: 3, labels: ["shape:live-proof"], blockedBy: [2] }),
      impl(4, { blockedBy: [3] }),
      issue({ number: 5, labels: ["shape:impl", "ready-for-human"] }),
    ]);
    expect(measure.liveGateItems).toEqual([2, 3]);
    expect(measure.liveGates).toBe(2);
  });

  it("does not count a live gate that no chain of open tickets passes through", () => {
    const measure = measured([
      impl(1),
      issue({ number: 2, labels: ["shape:live-proof"] }),
    ]);
    expect(measure.liveGateItems).toEqual([]);
    expect(measure.liveGates).toBe(0);
  });
});

describe("gateOf: the trial passes when it meets two of its three targets", () => {
  it("meets no target at the baseline numbers, and fails", () => {
    expect(gateOf(at(5, 2, 3))).toEqual({
      targets: [
        {
          name: "depth",
          direction: "atMost",
          target: 3,
          actual: 5,
          met: false,
        },
        {
          name: "parallel",
          direction: "atLeast",
          target: 8,
          actual: 2,
          met: false,
        },
        {
          name: "liveGates",
          direction: "atMost",
          target: 2,
          actual: 3,
          met: false,
        },
      ],
      metCount: 0,
      passed: false,
    });
  });

  it("meets one target, and fails", () => {
    const gate = gateOf(at(3, 2, 3));
    expect(gate.metCount).toBe(1);
    expect(gate.passed).toBe(false);
  });

  it("meets two targets at their exact thresholds, and passes", () => {
    const gate = gateOf(at(3, 8, 3));
    expect(gate.metCount).toBe(2);
    expect(gate.passed).toBe(true);
  });

  it("meets all three targets, and passes", () => {
    const gate = gateOf(at(3, 10, 2));
    expect(gate.metCount).toBe(3);
    expect(gate.passed).toBe(true);
  });

  it("never meets the depth target while no critical path exists", () => {
    const gate = gateOf(at(null, 10, 2));
    expect(gate.targets[0]).toEqual({
      name: "depth",
      direction: "atMost",
      target: 3,
      actual: null,
      met: false,
    });
    expect(gate.metCount).toBe(2);
    expect(gate.passed).toBe(true);
  });

  it("misses each threshold by one, so depth 4, parallel 7 and live gates 3 meet none", () => {
    expect(gateOf(at(4, 7, 3)).metCount).toBe(0);
  });
});

describe("compareMeasures: the before and after numbers, with the change", () => {
  it("gives each number its before, after and change, and no change to a missing depth", () => {
    expect(compareMeasures(at(5, 2, 3), at(3, 10, 2))).toEqual({
      depth: { before: 5, after: 3, change: -2 },
      parallel: { before: 2, after: 10, change: 8 },
      liveGates: { before: 3, after: 2, change: -1 },
    });
    expect(compareMeasures(at(null, 2, 3), at(3, 2, 3)).depth).toEqual({
      before: null,
      after: 3,
      change: null,
    });
  });
});

describe("parseMeasureRecord: reads back the record plan graph-check --measure --json writes", () => {
  it("returns the measure a --json record holds, whole", () => {
    const measure: GraphMeasure = {
      depth: 4,
      parallel: 2,
      liveGates: 1,
      criticalPath: [1, 2, 3, 4],
      parallelItems: [10, 11],
      liveGateItems: [3],
    };
    const text = JSON.stringify({ feature: 2154, measure, cycles: [] });
    expect(parseMeasureRecord(text)).toEqual(measure);
  });

  it("reads a record with no critical path, its depth null", () => {
    const measure = at(null, 0, 0);
    expect(parseMeasureRecord(JSON.stringify({ measure }))).toEqual(measure);
  });

  it("refuses a file that holds no measure, and names the command that writes one", () => {
    const message =
      "The baseline file is not a graph-check --measure record. Write one with plan graph-check <feature> --measure --json, then pass that file to --baseline.";
    expect(() => parseMeasureRecord('{"feature": 2154}')).toThrow(
      new GraphMeasureError(message),
    );
    expect(() => parseMeasureRecord("not json")).toThrow(
      new GraphMeasureError(message),
    );
  });

  it("refuses a count that is not a whole number, and names the same command", () => {
    const text = JSON.stringify({
      measure: { ...at(3, 2, 1), parallel: -1 },
    });
    expect(() => parseMeasureRecord(text)).toThrow(GraphMeasureError);
  });
});
