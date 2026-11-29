import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief } from "../decision/index.js";
import {
  GraphBuildError,
  GraphReadError,
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  readGraphIssues,
  type CriticalPath,
  type Finding,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { draftIssues } from "./plan-graph-check-draft.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";

// The graph reader, graph builder, rules, decision parser, draft reader and repository lookup are
// each another unit's (ADR 0098): this spec fixes what each returns and checks what the command
// passes to it. The real rules run in integration/cli/plan-graph-check.spec.ts.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWorkGraph: vi.fn(),
  checkGraph: vi.fn(),
  criticalPathOf: vi.fn(),
  readGraphIssues: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./plan-graph-check-draft.js", () => ({ draftIssues: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));

const ISSUES: IssueInput[] = [
  { number: 11, state: "open", labels: [], body: "", blockedBy: [] },
];
const GRAPH: WorkGraph = { nodes: new Map(), edges: [] };
const PATH: CriticalPath = { tickets: [11, 12], proofTail: 0 };
const CRITICAL: Finding = {
  rule: "critical-path",
  severity: "info",
  issue: 11,
  message:
    "The critical path is 2 tickets deep: #11 blocks #12; its proof tail is 0 links.",
  fix: "Nothing to fix; this is the chain the rest of the work waits on.",
};
const CYCLE: Finding = {
  rule: "cycle",
  severity: "error",
  issue: 11,
  message:
    "Issues #11 blocks #12 blocks #11 form a loop, so none of them can start first.",
  fix: "Remove one of these blocked-by links on GitHub.",
};
const SHAPE: Finding = {
  rule: "shape",
  severity: "error",
  issue: 13,
  message: "#13 has no shape, so the graph cannot place it in a chain.",
  fix: "Add one shape label to #13: shape:impl.",
};

interface RunOptions {
  operand?: string;
  json?: boolean;
  flags?: Record<string, string | boolean>;
  files?: Record<string, string>;
}

function run(options: RunOptions = {}) {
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
    readFile,
    out: () => out.join(""),
  };
}

beforeEach(() => {
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(criticalPathOf).mockReturnValue(PATH);
  vi.mocked(checkGraph).mockReturnValue([]);
  vi.mocked(draftIssues).mockReturnValue(ISSUES);
});

describe("plan graph-check: the feature it reads", () => {
  it("reads the feature's parent and sub-issues through the reader, on the runner, in the repository", async () => {
    const check = run({ operand: "10" });
    await check.exit();
    expect(repoName).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(readGraphIssues).toHaveBeenCalledWith(
      check.runner,
      "corekraft/kore",
      { kind: "feature", parent: 10 },
    );
  });

  it("builds the graph from the issues it read, and checks it with decide's brief parser", async () => {
    await run({ operand: "10" }).exit();
    expect(buildWorkGraph).toHaveBeenCalledWith(ISSUES);
    expect(checkGraph).toHaveBeenCalledWith(GRAPH, ISSUES, parseBrief);
  });

  it("refuses a feature the reader cannot read, with the reader's message", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError("Issue #10 was not found in corekraft/kore."),
    );
    await expect(run({ operand: "10" }).exit()).rejects.toThrow(
      new CommandError("Issue #10 was not found in corekraft/kore."),
    );
  });

  it("refuses when the repository lookup fails, with its message", async () => {
    vi.mocked(repoName).mockRejectedValue(
      new QueueError("gh repo view failed: no output."),
    );
    await expect(run({ operand: "10" }).exit()).rejects.toThrow(
      /gh repo view failed/,
    );
  });

  it("refuses a feature whose issues cannot form a graph, with the builder's message", async () => {
    vi.mocked(buildWorkGraph).mockImplementation(() => {
      throw new GraphBuildError("Issue #12 is listed twice.");
    });
    await expect(run({ operand: "10" }).exit()).rejects.toThrow(
      /Issue #12 is listed twice/,
    );
  });

  it("lets an error it does not name propagate, since it is a bug", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(new Error("unexpected"));
    await expect(run({ operand: "10" }).exit()).rejects.toThrow("unexpected");
  });

  it("refuses a missing or non-numeric feature, and a feature given with --from", async () => {
    await expect(run().exit()).rejects.toThrow(/Missing or invalid feature/);
    await expect(run({ operand: "abc" }).exit()).rejects.toThrow(
      /Missing or invalid feature/,
    );
    await expect(
      run({ operand: "10", flags: { from: "draft.json" } }).exit(),
    ).rejects.toThrow(/not both/);
  });

  it("refuses --from given without a file path", async () => {
    await expect(run({ flags: { from: true } }).exit()).rejects.toThrow(
      /--from needs the path/,
    );
  });
});

describe("plan graph-check: the report it prints", () => {
  it("prints the critical path and no findings on a clean feature, with exit 0", async () => {
    const check = run({ operand: "10" });
    expect(await check.exit()).toBe(0);
    expect(check.out()).toBe(
      "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\nNo findings.\n",
    );
  });

  it("prints each cycle and finding with its fix, leaves out the critical-path line, and exits 1", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, SHAPE]);
    const check = run({ operand: "10" });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toBe(
      "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\n" +
        "cycle #11: Issues #11 blocks #12 blocks #11 form a loop, so none of them can start first.\n" +
        "  Remove one of these blocked-by links on GitHub.\n" +
        "shape #13: #13 has no shape, so the graph cannot place it in a chain.\n" +
        "  Add one shape label to #13: shape:impl.\n",
    );
  });

  it("says there is no critical path while the open tickets hold a loop, and exits 1", async () => {
    vi.mocked(criticalPathOf).mockReturnValue(undefined);
    vi.mocked(checkGraph).mockReturnValue([CYCLE]);
    const check = run({ operand: "10" });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toMatch(
      /^Critical path: none, because no ticket is open or the open tickets hold a loop/,
    );
  });

  it("uses the singular for one ticket and one link", async () => {
    vi.mocked(criticalPathOf).mockReturnValue({ tickets: [11], proofTail: 1 });
    const check = run({ operand: "10" });
    await check.exit();
    expect(check.out()).toContain(
      "Critical path: 1 ticket deep: #11; proof tail 1 link.",
    );
  });

  it("prints the structured report under --json: the path, the cycles and the findings", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, SHAPE]);
    const check = run({ operand: "10", json: true });
    expect(await check.exit()).toBe(1);
    expect(JSON.parse(check.out())).toEqual({
      feature: 10,
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [CYCLE],
      findings: [SHAPE],
    });
  });

  it("prints a JSON report with empty lists and exit 0 on a clean feature", async () => {
    const check = run({ operand: "10", json: true });
    expect(await check.exit()).toBe(0);
    expect(JSON.parse(check.out())).toEqual({
      feature: 10,
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [],
      findings: [],
    });
  });
});

describe("plan graph-check: a draft graph", () => {
  it("reads the draft from the working directory, and checks it with no GitHub read", async () => {
    const check = run({
      flags: { from: "draft.json" },
      files: { "/work/draft.json": '{"nodes": []}' },
    });
    expect(await check.exit()).toBe(0);
    expect(check.readFile).toHaveBeenCalledWith("/work/draft.json");
    expect(draftIssues).toHaveBeenCalledWith('{"nodes": []}');
    expect(repoName).not.toHaveBeenCalled();
    expect(readGraphIssues).not.toHaveBeenCalled();
    expect(check.runner.run).not.toHaveBeenCalled();
  });

  it("reports a draft as a null feature under --json", async () => {
    const check = run({
      flags: { from: "draft.json" },
      json: true,
      files: { "/work/draft.json": "{}" },
    });
    await check.exit();
    expect(JSON.parse(check.out())).toMatchObject({ feature: null });
  });

  it("refuses a draft file it cannot read, naming the path", async () => {
    await expect(
      run({ flags: { from: "missing.json" } }).exit(),
    ).rejects.toThrow(/Cannot read the draft graph \/work\/missing\.json/);
  });

  it("refuses a draft the draft reader rejects, with the reader's message", async () => {
    vi.mocked(draftIssues).mockImplementation(() => {
      throw new CommandError(
        'The draft graph needs a top-level "nodes" array.',
      );
    });
    await expect(
      run({
        flags: { from: "draft.json" },
        files: { "/work/draft.json": "[]" },
      }).exit(),
    ).rejects.toThrow(/needs a top-level "nodes" array/);
  });
});
