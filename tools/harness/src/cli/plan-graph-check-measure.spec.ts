import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GraphMeasureError,
  compareMeasures,
  gateOf,
  measureOf,
  parseMeasureRecord,
  type GraphMeasure,
  type IssueInput,
  type MeasureComparison,
  type TrialGate,
  type WorkGraph,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import {
  measureLines,
  measureReportOf,
  measureRequestOf,
  type MeasureReport,
} from "./plan-graph-check-measure.js";

// The measure run of plan graph-check: which flags it accepts, the baseline it reads, and the lines it
// prints. The graph, the measurement, the comparison, the gate and the record parser are each another
// unit's (ADR 0098), so this spec fixes what the command passes to them and what it prints of them.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  compareMeasures: vi.fn(),
  gateOf: vi.fn(),
  measureOf: vi.fn(),
  parseMeasureRecord: vi.fn(),
}));

const GRAPH: WorkGraph = { nodes: new Map(), edges: [] };
const ISSUES: IssueInput[] = [
  { number: 1, state: "open", labels: [], body: "", blockedBy: [] },
];

const BEFORE: GraphMeasure = {
  depth: 5,
  parallel: 2,
  liveGates: 3,
  criticalPath: [1, 2, 3, 4, 5],
  parallelItems: [10, 11],
  liveGateItems: [2, 3, 4],
};
const AFTER: GraphMeasure = {
  depth: 3,
  parallel: 10,
  liveGates: 2,
  criticalPath: [1, 2, 3],
  parallelItems: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  liveGateItems: [2, 3],
};
const COMPARISON: MeasureComparison = {
  depth: { before: 5, after: 3, change: -2 },
  parallel: { before: 2, after: 10, change: 8 },
  liveGates: { before: 3, after: 2, change: -1 },
};
const GATE: TrialGate = {
  targets: [
    { name: "depth", direction: "atMost", target: 3, actual: 3, met: true },
    {
      name: "parallel",
      direction: "atLeast",
      target: 8,
      actual: 10,
      met: true,
    },
    { name: "liveGates", direction: "atMost", target: 2, actual: 2, met: true },
  ],
  metCount: 3,
  passed: true,
};
const FAILED_GATE: TrialGate = {
  targets: [
    { name: "depth", direction: "atMost", target: 3, actual: 5, met: false },
    {
      name: "parallel",
      direction: "atLeast",
      target: 8,
      actual: 2,
      met: false,
    },
    { name: "liveGates", direction: "atMost", target: 2, actual: 3, met: true },
  ],
  metCount: 1,
  passed: false,
};
const RECORD = '{"measure": {"depth": 5}}';

const FEATURE = { feature: 2154, label: null };
const LABEL = { feature: null, label: "plan18-graph" };

function context(
  flags: Record<string, string | boolean> = {},
  files: Record<string, string> = {},
) {
  const readFile = vi.fn((path: string) => {
    const text = files[path];
    return text === undefined
      ? Promise.reject(new Error(`ENOENT: no such file ${path}`))
      : Promise.resolve(text);
  });
  const ctx = contextWith(
    {
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      fs: { readFile },
      stdout: () => undefined,
      stderr: () => undefined,
    },
    flags,
  );
  return { ctx, readFile };
}

beforeEach(() => {
  vi.mocked(measureOf).mockReturnValue(AFTER);
  vi.mocked(compareMeasures).mockReturnValue(COMPARISON);
  vi.mocked(gateOf).mockReturnValue(GATE);
  vi.mocked(parseMeasureRecord).mockReturnValue(BEFORE);
});

describe("measureRequestOf: --measure reads a feature or a label, and --baseline needs --measure", () => {
  it("returns nothing without --measure, so the check runs as it did", () => {
    const { ctx } = context();
    expect(measureRequestOf(ctx, { kind: "feature", parent: 2154 })).toBe(
      undefined,
    );
  });

  it("refuses --baseline without --measure, and names the command to give", () => {
    const { ctx } = context({ baseline: "before.json" });
    expect(() =>
      measureRequestOf(ctx, { kind: "feature", parent: 2154 }),
    ).toThrow(
      new CommandError(
        "--baseline compares a --measure run, so give --measure with it, such as `harness plan graph-check 2154 --measure --baseline before.json`.",
      ),
    );
  });

  it("refuses --measure with --all or --from, which read no feature or label", () => {
    const { ctx } = context({ measure: true });
    const message =
      "--measure reads a feature or a label, so leave out --all and --from. Give a feature number, such as `harness plan graph-check 2154 --measure`, or a label with --label.";
    expect(() => measureRequestOf(ctx, { kind: "open" })).toThrow(
      new CommandError(message),
    );
    expect(() =>
      measureRequestOf(ctx, { kind: "draft", file: "draft.json" }),
    ).toThrow(new CommandError(message));
  });

  it("returns the baseline path with --measure, and none when no baseline is given", () => {
    const { ctx: withFile } = context({
      measure: true,
      baseline: "before.json",
    });
    expect(
      measureRequestOf(withFile, { kind: "feature", parent: 2154 }),
    ).toEqual({ baseline: "before.json" });
    const { ctx: bare } = context({ measure: true });
    expect(
      measureRequestOf(bare, { kind: "label", label: "plan18-graph" })
        ?.baseline,
    ).toBe(undefined);
  });
});

describe("measureReportOf: the trial's numbers for a feature or a label", () => {
  it("measures the graph and its issues, and reads no file without a baseline", async () => {
    const { ctx, readFile } = context();
    const report = await measureReportOf(
      ctx,
      FEATURE,
      GRAPH,
      ISSUES,
      undefined,
    );
    expect(measureOf).toHaveBeenCalledWith(GRAPH, ISSUES);
    expect(readFile).not.toHaveBeenCalled();
    expect(report).toEqual({ feature: 2154, label: null, measure: AFTER });
  });

  it("reads the baseline record from the working directory, compares it, and gates the new numbers", async () => {
    const { ctx, readFile } = context({}, { "/work/before.json": RECORD });
    const report = await measureReportOf(
      ctx,
      LABEL,
      GRAPH,
      ISSUES,
      "before.json",
    );
    expect(readFile).toHaveBeenCalledWith("/work/before.json");
    expect(parseMeasureRecord).toHaveBeenCalledWith(RECORD);
    expect(compareMeasures).toHaveBeenCalledWith(BEFORE, AFTER);
    expect(gateOf).toHaveBeenCalledWith(AFTER);
    expect(report).toEqual({
      feature: null,
      label: "plan18-graph",
      measure: AFTER,
      baseline: {
        file: "before.json",
        measure: BEFORE,
        comparison: COMPARISON,
        gate: GATE,
      },
    });
  });

  it("refuses a baseline it cannot read, naming its path and the fix", async () => {
    const { ctx } = context();
    await expect(
      measureReportOf(ctx, FEATURE, GRAPH, ISSUES, "missing.json"),
    ).rejects.toThrow(
      new CommandError(
        "Cannot read the baseline record /work/missing.json (ENOENT: no such file /work/missing.json). Check the path, then rerun.",
      ),
    );
  });

  it("refuses a baseline the record reader rejects, with its message", async () => {
    const { ctx } = context({}, { "/work/before.json": "{}" });
    vi.mocked(parseMeasureRecord).mockImplementation(() => {
      throw new GraphMeasureError("the record is not a measure");
    });
    await expect(
      measureReportOf(ctx, FEATURE, GRAPH, ISSUES, "before.json"),
    ).rejects.toThrow(new CommandError("the record is not a measure"));
  });
});

describe("measureLines: the three numbers, and the baseline and gate when given", () => {
  const featureReport: MeasureReport = { ...FEATURE, measure: AFTER };

  it("prints the three numbers with their tickets, and no baseline without one", () => {
    expect(measureLines(featureReport)).toEqual([
      "Trial measure for feature #2154:",
      "  Chain depth: 3 tickets, #1 blocks #2 blocks #3.",
      "  Parallel items (open, unblocked, unassigned contracts and implementations): 10 (#10, #11, #12, #13, #14, #15, #16, #17, #18, #19)",
      "  Live gates on the critical path (live-proof and owner-action tickets): 2 (#2, #3)",
    ]);
  });

  it("names a missing depth as none, with why, and names a label as its scope", () => {
    const lines = measureLines({
      feature: null,
      label: "plan18-graph",
      measure: { ...AFTER, depth: null, criticalPath: [] },
    });
    expect(lines[0]).toBe("Trial measure for label plan18-graph:");
    expect(lines[1]).toBe(
      "  Chain depth: none, because no ticket is open or the open tickets hold a loop (see the cycles).",
    );
  });
});

describe("measureLines: the change against a baseline, and the gate", () => {
  const featureReport: MeasureReport = { ...FEATURE, measure: AFTER };

  it("prints the change against the baseline, then the gate with each target", () => {
    expect(
      measureLines({
        ...featureReport,
        baseline: {
          file: "before.json",
          measure: BEFORE,
          comparison: COMPARISON,
          gate: GATE,
        },
      }).slice(4),
    ).toEqual([
      "Against baseline before.json:",
      "  Chain depth: 5 to 3 (-2).",
      "  Parallel items: 2 to 10 (+8).",
      "  Live gates: 3 to 2 (-1).",
      "Gate (two of three targets needed): passed, 3 of 3 met.",
      "  Chain depth 3 or less: met (3).",
      "  Parallel items 8 or more: met (10).",
      "  Live gates 2 or less: met (2).",
    ]);
  });

  it("prints a failed gate, and a depth with no baseline number as none to 3", () => {
    const lines = measureLines({
      ...featureReport,
      baseline: {
        file: "before.json",
        measure: { ...BEFORE, depth: null },
        comparison: {
          ...COMPARISON,
          depth: { before: null, after: 3, change: null },
        },
        gate: FAILED_GATE,
      },
    });
    expect(lines).toContain("  Chain depth: none to 3.");
    expect(lines).toContain(
      "Gate (two of three targets needed): not passed, 1 of 3 met.",
    );
    expect(lines).toContain("  Chain depth 3 or less: not met (5).");
  });
});
