import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding, RuleName } from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import {
  graphReportOf,
  openGraphOf,
  renderGraph,
  TOP_FINDINGS,
} from "./lanes-graph.js";
import { wholeGraphOf, type WholeGraph } from "./plan-graph-check.js";
import { issuesOf } from "./plan-graph-check-source.js";

// The graph report `lanes sync` appends (#2202). The whole-graph check and the source of its issues are
// each another unit's (ADR 0098): this spec fixes what the report reads, what it counts and how it prints.
vi.mock("./plan-graph-check.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  wholeGraphOf: vi.fn(),
}));
vi.mock("./plan-graph-check-source.js", () => ({ issuesOf: vi.fn() }));

const ISSUES = [
  { number: 11, state: "open" as const, labels: [], body: "", blockedBy: [] },
];

const finding = (rule: RuleName, issue: number): Finding => ({
  rule,
  severity: "error",
  issue,
  message: `${rule} problem on #${issue}.`,
  fix: `Fix ${rule} on #${issue}.`,
});

const CYCLE = finding("cycle", 11);
const OWNER = finding("owner-action", 14);
const DECISION = finding("decision", 15);

const GRAPH: WholeGraph = {
  criticalPath: null,
  cycles: [],
  findings: [],
  legacy: { count: 0, issues: [] },
};

const context = () =>
  contextWith({
    runner: { run: vi.fn() },
    root: () => Promise.resolve("/repo"),
    stdout: () => undefined,
    stderr: () => undefined,
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(issuesOf).mockResolvedValue(ISSUES);
  vi.mocked(wholeGraphOf).mockReturnValue(GRAPH);
});

describe("the graph report of lanes sync: what it reads and checks", () => {
  it("reads the whole open graph through the same source graph-check --all reads", async () => {
    const ctx = context();
    await graphReportOf(ctx);
    expect(issuesOf).toHaveBeenCalledWith(ctx, { kind: "open" });
  });

  it("checks the open graph a pass already read, and reads none itself (#2234)", async () => {
    await graphReportOf(context(), { issues: ISSUES });
    expect(issuesOf).not.toHaveBeenCalled();
    expect(wholeGraphOf).toHaveBeenCalledWith(ISSUES);
  });

  it("reports the reason a pass's failed read carries, and checks nothing", async () => {
    expect(await graphReportOf(context(), { error: "gh failed." })).toEqual({
      error: "gh failed.",
    });
    expect(wholeGraphOf).not.toHaveBeenCalled();
  });

  it("checks the issues it read with the whole-graph check, once", async () => {
    await graphReportOf(context());
    expect(wholeGraphOf).toHaveBeenCalledTimes(1);
    expect(wholeGraphOf).toHaveBeenCalledWith(ISSUES);
  });
});

describe("the graph report of lanes sync: what it counts", () => {
  it("counts cycles and findings together, and the legacy unshaped tickets apart", async () => {
    vi.mocked(wholeGraphOf).mockReturnValue({
      ...GRAPH,
      cycles: [CYCLE],
      findings: [OWNER, DECISION],
      legacy: { count: 3, issues: [20, 21, 22] },
    });
    expect(await graphReportOf(context())).toEqual({
      findings: 3,
      legacy: 3,
      top: [CYCLE, OWNER, DECISION],
    });
  });

  it("names the top findings, cycles first, and no more than TOP_FINDINGS of them", async () => {
    const many = Array.from({ length: TOP_FINDINGS + 2 }, (_, i) =>
      finding("owner-action", 100 + i),
    );
    vi.mocked(wholeGraphOf).mockReturnValue({
      ...GRAPH,
      cycles: [CYCLE],
      findings: many,
    });
    const report = await graphReportOf(context());
    expect(report).toMatchObject({ findings: TOP_FINDINGS + 3 });
    expect(report).toHaveProperty(
      "top",
      [CYCLE, ...many].slice(0, TOP_FINDINGS),
    );
  });

  it("reports an empty graph as no findings and no legacy tickets", async () => {
    expect(await graphReportOf(context())).toEqual({
      findings: 0,
      legacy: 0,
      top: [],
    });
  });
});

describe("the graph report of lanes sync: a check that cannot run", () => {
  it("returns the reason as an error when the graph cannot be read, and does not throw", async () => {
    vi.mocked(issuesOf).mockRejectedValue(
      new CommandError("gh api blocked_by of #11 failed. Check gh auth."),
    );
    expect(await graphReportOf(context())).toEqual({
      error: "gh api blocked_by of #11 failed. Check gh auth.",
    });
  });

  it("returns the reason as an error when the issues do not build a graph", async () => {
    vi.mocked(wholeGraphOf).mockImplementation(() => {
      throw new CommandError("Issue #11 is blocked by #99, which is not read.");
    });
    expect(await graphReportOf(context())).toEqual({
      error: "Issue #11 is blocked by #99, which is not read.",
    });
  });

  it("lets an error that is not a CommandError propagate, since it is a bug", async () => {
    vi.mocked(issuesOf).mockRejectedValue(new Error("unexpected"));
    await expect(graphReportOf(context())).rejects.toThrow("unexpected");
  });
});

describe("the open graph a pass reads once (#2234)", () => {
  it("returns the open issues, read through the same source graph-check --all reads", async () => {
    const ctx = context();
    expect(await openGraphOf(ctx)).toEqual({ issues: ISSUES });
    expect(issuesOf).toHaveBeenCalledWith(ctx, { kind: "open" });
  });

  it("returns a refused read as its reason, so the pass can report it", async () => {
    vi.mocked(issuesOf).mockRejectedValue(new CommandError("gh refused."));
    expect(await openGraphOf(context())).toEqual({ error: "gh refused." });
  });

  it("lets an error that is not a CommandError propagate, since it is a bug", async () => {
    vi.mocked(issuesOf).mockRejectedValue(new Error("unexpected"));
    await expect(openGraphOf(context())).rejects.toThrow("unexpected");
  });
});

describe("the graph report of lanes sync: its text form", () => {
  it("says there are no findings and how many legacy tickets there are, when the graph is clean", () => {
    expect(renderGraph({ findings: 0, legacy: 0, top: [] })).toBe(
      "Graph check, whole open graph (report only, the sync is unaffected): no findings; 0 open tickets with no shape (legacy).\n",
    );
  });

  it("counts the findings and the legacy tickets, then names each top finding with its fix", () => {
    expect(renderGraph({ findings: 2, legacy: 1, top: [CYCLE, OWNER] })).toBe(
      [
        "Graph check, whole open graph (report only, the sync is unaffected): 2 findings; 1 open ticket with no shape (legacy).",
        "cycle #11: cycle problem on #11.",
        "  Fix cycle on #11.",
        "owner-action #14: owner-action problem on #14.",
        "  Fix owner-action on #14.",
        "",
      ].join("\n"),
    );
  });

  it("says how many findings it did not name, and where the full list is", () => {
    const top = Array.from({ length: TOP_FINDINGS }, (_, i) =>
      finding("owner-action", i + 1),
    );
    const text = renderGraph({ findings: TOP_FINDINGS + 4, legacy: 0, top });
    expect(text).toMatch(
      /4 more: run harness plan graph-check --all for the full list\.\n$/,
    );
  });

  it("names the reason a check could not run, and says the sync is unaffected", () => {
    expect(renderGraph({ error: "gh failed." })).toBe(
      "Graph check, whole open graph (report only, the sync is unaffected): could not run: gh failed.\n",
    );
  });
});
