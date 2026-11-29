import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief } from "../decision/index.js";
import {
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  readGraphIssues,
  type CriticalPath,
  type Finding,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { repoName } from "./queue-gh.js";

// The whole-graph mode of `plan graph-check --all` (ADR 0192, plan 18 Step 3). The graph reader, the
// builder, the rules, the decision parser and the repository lookup are each another unit's (ADR
// 0098): this spec fixes what the command passes to them and what it prints and exits with.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWorkGraph: vi.fn(),
  checkGraph: vi.fn(),
  criticalPathOf: vi.fn(),
  readGraphIssues: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ parseBrief: vi.fn() }));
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
const OWNER: Finding = {
  rule: "owner-action",
  severity: "error",
  issue: 14,
  message: "#14 is an owner action with #15 waiting on it.",
  fix: "Close #14 or unblock #15 from it.",
};

/** The inventory the whole-graph check reads its mode from: its one entry, in the mode given. */
const inventoryIn = (mode: "audit" | "enforce") =>
  JSON.stringify({
    guardrails: [
      {
        rule: "graph-check-whole",
        kind: "report",
        mode,
        owner: "tools/harness/src/cli/plan-graph-check.ts",
        note: "Test fixture.",
      },
    ],
  });
const AUDIT = { "/repo/.claude/guardrails.yaml": inventoryIn("audit") };
const ENFORCE = { "/repo/.claude/guardrails.yaml": inventoryIn("enforce") };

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
    options.flags ?? { all: true },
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
  vi.mocked(criticalPathOf).mockReturnValue(PATH);
  vi.mocked(checkGraph).mockReturnValue([]);
});

describe("plan graph-check --all: the issues it reads", () => {
  it("reads every open issue through the reader, with no feature, in the repository", async () => {
    const check = run({ files: AUDIT });
    await check.exit();
    expect(repoName).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(readGraphIssues).toHaveBeenCalledWith(
      check.runner,
      "corekraft/kore",
      { kind: "open" },
    );
  });

  it("builds the whole graph and checks it with decide's brief parser", async () => {
    await run({ files: AUDIT }).exit();
    expect(buildWorkGraph).toHaveBeenCalledWith(ISSUES);
    expect(checkGraph).toHaveBeenCalledWith(GRAPH, ISSUES, parseBrief);
  });

  it("refuses --all with a feature number, and with --from, naming what to leave out", async () => {
    await expect(run({ operand: "10", files: AUDIT }).exit()).rejects.toThrow(
      /--all or a feature, not both/,
    );
    await expect(
      run({ flags: { all: true, from: "d.json" }, files: AUDIT }).exit(),
    ).rejects.toThrow(/--all or --from <file>, not both/);
    expect(readGraphIssues).not.toHaveBeenCalled();
  });
});

describe("plan graph-check --all: audit mode reports and exits 0", () => {
  it("exits 0 whatever it finds, and prints each cycle and finding with its fix", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, OWNER]);
    const check = run({ files: AUDIT });
    expect(await check.exit()).toBe(0);
    expect(check.out()).toBe(
      "Mode: audit (report only: exits 0 whatever it finds).\n" +
        "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\n" +
        "cycle #11: Issues #11 blocks #12 blocks #11 form a loop, so none of them can start first.\n" +
        "  Remove one of these blocked-by links on GitHub.\n" +
        "owner-action #14: #14 is an owner action with #15 waiting on it.\n" +
        "  Close #14 or unblock #15 from it.\n",
    );
  });

  it("reports unshaped open tickets as a legacy count and list, not as failures", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, SHAPE]);
    const check = run({ files: AUDIT });
    expect(await check.exit()).toBe(0);
    expect(check.out()).toContain(
      "Legacy: 1 open ticket with no shape: #13. Reported, not failed, until the shape labelling pass backfills them.\n",
    );
    expect(check.out()).not.toMatch(/^shape #13/m);
    expect(check.out()).not.toContain("No findings.");
  });

  it("prints a clean whole graph as No findings, with exit 0", async () => {
    const check = run({ files: AUDIT });
    expect(await check.exit()).toBe(0);
    expect(check.out()).toBe(
      "Mode: audit (report only: exits 0 whatever it finds).\n" +
        "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\n" +
        "No findings.\n",
    );
  });

  it("prints the whole-graph report under --json: mode, path, cycles, findings and the legacy list", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, OWNER, SHAPE]);
    const check = run({ files: AUDIT, json: true });
    expect(await check.exit()).toBe(0);
    expect(JSON.parse(check.out())).toEqual({
      mode: "audit",
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [CYCLE],
      findings: [OWNER],
      legacy: { count: 1, issues: [13] },
    });
  });
});

describe("plan graph-check --all: enforce mode fails on what it finds", () => {
  it("exits 1 on a finding once the inventory sets the rule to enforce (the fixture)", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, OWNER]);
    const check = run({ files: ENFORCE });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain("owner-action #14:");
    expect(check.out()).toMatch(/^Mode: enforce/);
  });

  it("exits 0 on a clean whole graph in enforce mode", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL]);
    expect(await run({ files: ENFORCE }).exit()).toBe(0);
  });

  it("fails an unshaped ticket in enforce mode, so enforcing waits for the shape backfill", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, SHAPE]);
    const check = run({ files: ENFORCE });
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain(
      "Legacy: 1 open ticket with no shape: #13. Each fails the check until it has a shape.\n",
    );
  });

  it("enforces a rule the inventory does not list, as every guardrail does", async () => {
    vi.mocked(checkGraph).mockReturnValue([OWNER]);
    const check = run({
      files: { "/repo/.claude/guardrails.yaml": '{"guardrails": []}' },
    });
    expect(await check.exit()).toBe(1);
  });
});
