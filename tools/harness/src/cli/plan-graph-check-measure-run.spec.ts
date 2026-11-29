import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  measureOf,
  readGraphIssues,
  type GraphMeasure,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { repoName } from "./queue-gh.js";

// `plan graph-check` with --label, --measure and --baseline: the label source, the measure lines after the
// report, and the --json record that --baseline reads back. The graph, rules and measure are each another
// unit's (ADR 0098), so they are mocked; the parser and gate of the record are real.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWorkGraph: vi.fn(),
  checkGraph: vi.fn(),
  criticalPathOf: vi.fn(),
  measureOf: vi.fn(),
  readGraphIssues: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));

const ISSUES: IssueInput[] = [
  { number: 11, state: "open", labels: [], body: "", blockedBy: [] },
];
const GRAPH: WorkGraph = { nodes: new Map(), edges: [] };
const MEASURED: GraphMeasure = {
  depth: 3,
  parallel: 10,
  liveGates: 2,
  criticalPath: [11, 12, 13],
  parallelItems: [14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
  liveGateItems: [12, 13],
};

function run(
  options: {
    operand?: string;
    json?: boolean;
    flags?: Record<string, string | boolean>;
    files?: Record<string, string>;
  } = {},
) {
  const out: string[] = [];
  const runner = { run: vi.fn() };
  const readFile = vi.fn((path: string) => {
    const text = options.files?.[path];
    return text === undefined
      ? Promise.reject(new Error(`ENOENT: no such file ${path}`))
      : Promise.resolve(text);
  });
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      fs: { readFile },
      stdout: (text: string) => out.push(text),
      stderr: () => undefined,
    },
    options.flags ?? {},
    options.json ?? false,
    options.operand,
  );
  return {
    exit: () => graphCheckCommand.run(context),
    runner,
    out: () => out.join(""),
  };
}

beforeEach(() => {
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(criticalPathOf).mockReturnValue(undefined);
  vi.mocked(checkGraph).mockReturnValue([]);
  vi.mocked(measureOf).mockReturnValue(MEASURED);
});

describe("plan graph-check: a label", () => {
  it("reads the label's open issues through the reader, and reports no feature", async () => {
    const check = run({ flags: { label: "plan18-graph" }, json: true });
    expect(await check.exit()).toBe(0);
    expect(readGraphIssues).toHaveBeenCalledWith(
      check.runner,
      "corekraft/kore",
      { kind: "label", label: "plan18-graph" },
    );
    expect(JSON.parse(check.out())).toEqual(
      expect.objectContaining({ feature: null }),
    );
  });

  it("refuses --label with a feature, naming what to leave out", async () => {
    await expect(
      run({ operand: "10", flags: { label: "plan18-graph" } }).exit(),
    ).rejects.toThrow(
      new CommandError(
        "Give one of a feature, --label, --from or --all. Each reads its own issues, so leave the others out.",
      ),
    );
  });

  it("refuses --label without a label name", async () => {
    await expect(run({ flags: { label: true } }).exit()).rejects.toThrow(
      new CommandError(
        "--label needs the name of a label, such as `harness plan graph-check --label plan18-graph`.",
      ),
    );
  });
});

describe("plan graph-check: --measure and its baseline", () => {
  it("prints the trial measure after the report, and keeps the check's exit code", async () => {
    const check = run({ operand: "10", flags: { measure: true } });
    expect(await check.exit()).toBe(0);
    expect(measureOf).toHaveBeenCalledWith(GRAPH, ISSUES);
    expect(check.out()).toBe(
      [
        "Critical path: none, because no ticket is open or the open tickets hold a loop (see the cycles).",
        "No findings.",
        "Trial measure for feature #10:",
        "  Chain depth: 3 tickets, #11 blocks #12 blocks #13.",
        "  Parallel items (open, unblocked, unassigned contracts and implementations): 10 (#14, #15, #16, #17, #18, #19, #20, #21, #22, #23)",
        "  Live gates on the critical path (live-proof and owner-action tickets): 2 (#12, #13)",
        "",
      ].join("\n"),
    );
  });

  it("keeps the measure in the --json report, and leaves it out without --measure", async () => {
    const measured = run({
      operand: "10",
      json: true,
      flags: { measure: true },
    });
    await measured.exit();
    expect(JSON.parse(measured.out())).toEqual(
      expect.objectContaining({ label: null, measure: MEASURED }),
    );
    const plain = run({ operand: "10", json: true });
    await plain.exit();
    expect(JSON.parse(plain.out())).not.toHaveProperty("measure");
  });

  it("reads back the --json record it wrote as a --baseline, and compares and gates with it", async () => {
    const first = run({ operand: "10", json: true, flags: { measure: true } });
    await first.exit();
    const second = run({
      operand: "10",
      flags: { measure: true, baseline: "before.json" },
      files: { "/work/before.json": first.out() },
    });
    expect(await second.exit()).toBe(0);
    expect(second.out()).toContain("Against baseline before.json:\n");
    expect(second.out()).toContain(
      "Gate (two of three targets needed): passed, 3 of 3 met.",
    );
  });

  it("refuses --baseline without --measure, before any GitHub read", async () => {
    const check = run({ operand: "10", flags: { baseline: "before.json" } });
    await expect(check.exit()).rejects.toThrow(
      /--baseline compares a --measure run/,
    );
    expect(readGraphIssues).not.toHaveBeenCalled();
  });

  it("refuses --measure with --all, which reads no feature or label", async () => {
    await expect(
      run({ flags: { measure: true, all: true } }).exit(),
    ).rejects.toThrow(/--measure reads a feature or a label/);
  });
});
