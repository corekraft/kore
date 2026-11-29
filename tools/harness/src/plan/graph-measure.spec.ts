import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueInput } from "./graph.js";
import { issue } from "./graph-support.js";
import { criticalPathOf } from "./graph-rules/index.js";
import { graphOf, link, ticket } from "./graph-rules/rule-fixtures.js";
import {
  GraphMeasureError,
  compareMeasures,
  gateOf,
  measureOf,
  parseMeasureRecord,
  type GraphMeasure,
} from "./graph-measure.js";

// The trial measurement (ADR 0192, plan 18 Step 3): chain depth, parallel items and live gates of a
// work graph, the 2-of-3 gate, and the record --json writes and --baseline reads back. The graph is
// plain data and the critical path is mocked, so each number is read from what this module does with
// its inputs. The real graph builder and the real critical path are checked in integration.
vi.mock("./graph-rules/index.js", () => ({ criticalPathOf: vi.fn() }));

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

beforeEach(() => {
  vi.mocked(criticalPathOf).mockReturnValue(undefined);
});

describe("measureOf: chain depth is the critical path's ticket count", () => {
  it("counts the critical path's tickets, and names them in order", () => {
    const graph = graphOf([ticket(1), ticket(2), ticket(3), ticket(4)], []);
    vi.mocked(criticalPathOf).mockReturnValue({
      tickets: [1, 2, 3, 4],
      proofTail: 0,
    });
    const measure = measureOf(graph, []);
    expect(criticalPathOf).toHaveBeenCalledWith(graph);
    expect(measure.depth).toBe(4);
    expect(measure.criticalPath).toEqual([1, 2, 3, 4]);
  });

  it("has no depth, not zero, when the graph has no critical path", () => {
    const measure = measureOf(graphOf([ticket(1)], []), []);
    expect(measure.depth).toBeNull();
    expect(measure.criticalPath).toEqual([]);
  });
});

describe("measureOf: parallel items are open, unblocked, unassigned contracts and implementations", () => {
  const issues: IssueInput[] = [issue({ number: 14, assignees: ["junners"] })];
  const graph = graphOf(
    [
      ticket(10, { shape: "impl" }),
      ticket(11, { shape: "contract" }),
      ticket(12, { shape: "decision" }),
      ticket(13, { shape: "live-proof" }),
      ticket(14, { shape: "impl" }),
      ticket(15, { shape: "impl" }),
      ticket(16, { shape: "impl" }),
      ticket(17, { shape: "impl" }),
      ticket(18, { shape: "impl", state: "closed" }),
      ticket(19),
      ticket(20, { shape: "impl", state: "closed" }),
    ],
    [link(10, 15), link(20, 16), link(10, 17, "needed-to-build", true)],
  );

  it("counts each open unblocked unassigned contract and implementation, and no other", () => {
    const measure = measureOf(graph, issues);
    expect(measure.parallelItems).toEqual([10, 11, 16, 17]);
    expect(measure.parallel).toBe(4);
  });

  it("holds back an implementation with an open decision as a blocker, and a decision is never a parallel item", () => {
    const measure = measureOf(
      graphOf(
        [ticket(21, { shape: "decision" }), ticket(22, { shape: "impl" })],
        [link(21, 22)],
      ),
      [],
    );
    expect(measure.parallelItems).toEqual([]);
    expect(measure.parallel).toBe(0);
  });
});

describe("measureOf: live gates are the live-proof and owner-action tickets on the critical path", () => {
  it("counts the live proofs and owner actions the path passes through, and no other ticket", () => {
    vi.mocked(criticalPathOf).mockReturnValue({
      tickets: [1, 2, 3, 4],
      proofTail: 0,
    });
    const measure = measureOf(
      graphOf(
        [
          ticket(1, { shape: "impl" }),
          ticket(2, { shape: "decision", ownerAction: true }),
          ticket(3, { shape: "live-proof" }),
          ticket(4, { shape: "impl" }),
          ticket(5, { shape: "impl", ownerAction: true }),
        ],
        [],
      ),
      [],
    );
    expect(measure.liveGateItems).toEqual([2, 3]);
    expect(measure.liveGates).toBe(2);
  });

  it("does not count a live gate that the critical path does not pass through", () => {
    vi.mocked(criticalPathOf).mockReturnValue({ tickets: [1], proofTail: 0 });
    const measure = measureOf(
      graphOf(
        [ticket(1, { shape: "impl" }), ticket(2, { shape: "live-proof" })],
        [],
      ),
      [],
    );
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
