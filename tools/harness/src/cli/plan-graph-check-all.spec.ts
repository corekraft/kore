import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief } from "../decision/index.js";
import {
  GuardrailError,
  modeOf,
  readInventory,
  type Inventory,
} from "../guardrail/index.js";
import {
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  type CriticalPath,
  type Finding,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { issuesOf, sourceOf } from "./plan-graph-check-source.js";

// The whole-graph mode of `plan graph-check --all` (ADR 0192, plan 18 Step 3). The graph builder, the
// rules, the decision parser, the source of the issues and the inventory are each another unit's
// (ADR 0098): this spec fixes what the command passes to them and what it prints and exits with.
// The real GuardrailError stays, so a refusal from the inventory reads as the command's own.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWorkGraph: vi.fn(),
  checkGraph: vi.fn(),
  criticalPathOf: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./plan-graph-check-source.js", () => ({
  sourceOf: vi.fn(),
  issuesOf: vi.fn(),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  modeOf: vi.fn(),
  readInventory: vi.fn(),
}));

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

/** The inventory as read: it lists the whole-graph rule, which the mode the test sets belongs to. */
const LISTED: Inventory = {
  guardrails: [
    {
      rule: "graph-check-whole",
      kind: "report",
      mode: "audit",
      owner: "tools/harness/src/cli/plan-graph-check.ts",
    },
  ],
};

interface RunOptions {
  json?: boolean;
}

function run(options: RunOptions = {}) {
  const out: string[] = [];
  const runner = { run: vi.fn() };
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      fs: { readFile: vi.fn() },
      stdout: (text: string) => out.push(text),
      stderr: () => undefined,
    },
    {},
    options.json ?? false,
    undefined,
  );
  return {
    exit: () => graphCheckCommand.run(context),
    context,
    out: () => out.join(""),
  };
}

/** Sets the mode the inventory gives the whole-graph rule, as the command reads it. */
const modeIs = (mode: "audit" | "enforce") =>
  vi.mocked(modeOf).mockReturnValue(mode);

beforeEach(() => {
  vi.mocked(sourceOf).mockReturnValue({ kind: "open" });
  vi.mocked(issuesOf).mockResolvedValue(ISSUES);
  vi.mocked(readInventory).mockResolvedValue(LISTED);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(criticalPathOf).mockReturnValue(PATH);
  vi.mocked(checkGraph).mockReturnValue([]);
  modeIs("audit");
});

describe("plan graph-check --all: the issues it reads", () => {
  it("reads the whole open graph through the source, not a feature", async () => {
    const check = run();
    await check.exit();
    expect(sourceOf).toHaveBeenCalledWith(check.context);
    expect(issuesOf).toHaveBeenCalledWith(check.context, { kind: "open" });
  });

  it("builds the whole graph and checks it with decide's brief parser", async () => {
    await run().exit();
    expect(buildWorkGraph).toHaveBeenCalledWith(ISSUES);
    expect(checkGraph).toHaveBeenCalledWith(GRAPH, ISSUES, parseBrief);
  });

  it("refuses an unreadable inventory, naming it, before any GitHub read", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      new GuardrailError(
        ".claude/guardrails.yaml is missing, so no guard rule has a declared mode.",
      ),
    );
    await expect(run().exit()).rejects.toThrow(/guardrails\.yaml is missing/);
    expect(issuesOf).not.toHaveBeenCalled();
  });

  it("reads the mode from the whole-graph rule in the inventory at the repository root", async () => {
    await run().exit();
    expect(readInventory).toHaveBeenCalledWith(expect.any(Function), "/repo");
    expect(modeOf).toHaveBeenCalledWith(LISTED, "graph-check-whole");
  });
});

describe("plan graph-check --all: audit mode reports and exits 0", () => {
  it("exits 0 whatever it finds, and prints each cycle and finding with its fix", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, OWNER]);
    const check = run();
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
    const check = run();
    expect(await check.exit()).toBe(0);
    expect(check.out()).toContain(
      "Legacy: 1 open ticket with no shape: #13. Reported, not failed, until the shape labelling pass backfills them.\n",
    );
    expect(check.out()).not.toMatch(/^shape #13/m);
    expect(check.out()).not.toContain("No findings.");
  });

  it("prints a clean whole graph as No findings, with exit 0", async () => {
    const check = run();
    expect(await check.exit()).toBe(0);
    expect(check.out()).toBe(
      "Mode: audit (report only: exits 0 whatever it finds).\n" +
        "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\n" +
        "No findings.\n",
    );
  });

  it("prints the whole-graph report under --json: mode, path, cycles, findings and the legacy list", async () => {
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, CYCLE, OWNER, SHAPE]);
    const check = run({ json: true });
    expect(await check.exit()).toBe(0);
    expect(JSON.parse(check.out())).toEqual({
      mode: "audit",
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [CYCLE],
      findings: [OWNER],
      legacy: { count: 1, issues: [13] },
    });
  });

  it("is audit, report-only and exit 0, when the inventory does not list the whole-graph rule", async () => {
    vi.mocked(readInventory).mockResolvedValue({ guardrails: [] });
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, OWNER]);
    const check = run();
    expect(await check.exit()).toBe(0);
    expect(check.out()).toMatch(/^Mode: audit/);
    expect(check.out()).toContain("owner-action #14:");
    expect(modeOf).not.toHaveBeenCalled();
  });
});

describe("plan graph-check --all: enforce mode fails on what it finds", () => {
  it("exits 1 on a finding once the inventory sets the rule to enforce (the fixture)", async () => {
    modeIs("enforce");
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, OWNER]);
    const check = run();
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain("owner-action #14:");
    expect(check.out()).toMatch(/^Mode: enforce/);
  });

  it("exits 0 on a clean whole graph in enforce mode", async () => {
    modeIs("enforce");
    vi.mocked(checkGraph).mockReturnValue([CRITICAL]);
    expect(await run().exit()).toBe(0);
  });

  it("fails an unshaped ticket in enforce mode, so enforcing waits for the shape backfill", async () => {
    modeIs("enforce");
    vi.mocked(checkGraph).mockReturnValue([CRITICAL, SHAPE]);
    const check = run();
    expect(await check.exit()).toBe(1);
    expect(check.out()).toContain(
      "Legacy: 1 open ticket with no shape: #13. Each fails the check until it has a shape.\n",
    );
  });
});
