import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FlowLimits } from "../flow/index.js";
import {
  buildWorkGraph,
  readGraphIssues,
  readRanking,
  type GraphEdge,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import {
  flowLimitLines,
  flowLimitRows,
  lanesReady,
  type FlowLimitReport,
  type ReadyItem,
} from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
import { flowLimitsOutcome } from "./queue-flow-limits.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";
import { repoName } from "./queue-gh.js";

// The flow limits lanes-ready reports (#2228), split from the lane listing's spec for its line limit. The
// readers, the ready rule, the limit read and the report functions are each another unit's (ADR 0098):
// these specs check what the command hands each one and prints what each returns, and what exit each mode gives.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readGraphIssues: vi.fn(),
  buildWorkGraph: vi.fn(),
  readRanking: vi.fn(),
}));
vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  lanesReady: vi.fn(),
  flowLimitRows: vi.fn(),
  flowLimitLines: vi.fn(),
}));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));
vi.mock("./queue-flow-limits.js", () => ({ flowLimitsOutcome: vi.fn() }));

const ISSUES: IssueInput[] = [
  {
    number: 4,
    state: "open",
    labels: ["plan18-graph"],
    body: "",
    blockedBy: [],
  },
];
const EDGES: GraphEdge[] = [
  { blocker: 1, blocked: 4, kind: "needed-to-build", hotFile: false },
];
const GRAPH: WorkGraph = { nodes: new Map(), edges: EDGES };
const READY: ReadyItem[] = [
  {
    number: 4,
    priority: 0,
    unblocks: 2,
    class: "standard",
    score: 0,
    createdAt: "2026-11-02T00:00:00Z",
  },
];
const READY_LINE = "#4 priority 0 unblocks 2 since 2026-11-02T00:00:00Z\n";
const LIMITS: FlowLimits = {
  lanes: [{ lane: "plan18-graph", open: 2, limit: 2, binds: true }],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 1, limit: 6, binds: false, flags: ["app-flags"] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};
/** What the report functions return, set per test: the figures under, or a lane at its limit. */
const UNDER_REPORT: FlowLimitReport = {
  rows: [],
  laneCount: 0,
  atLimit: false,
};
const AT_REPORT: FlowLimitReport = { rows: [], laneCount: 1, atLimit: true };

function run(options: { json?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const context = contextWith(
    {
      runner: { run: vi.fn() },
      fs: { readFile: vi.fn(), writeFile: vi.fn() },
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    {},
    options.json ?? false,
    "plan18-graph",
  );
  return {
    context,
    exit: () => lanesReadyCommand.run(context),
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

/** The flow limits outcome the command is handed: a mode with the figures, or with the read's error. */
const outcomeIs = (outcome: Awaited<ReturnType<typeof flowLimitsOutcome>>) =>
  vi.mocked(flowLimitsOutcome).mockResolvedValue(outcome);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(bdPriorities).mockResolvedValue(new Map([[4, 0]]));
  vi.mocked(readRanking).mockResolvedValue(null);
  vi.mocked(lanesReady).mockReturnValue(READY);
  vi.mocked(flowLimitRows).mockReturnValue(UNDER_REPORT);
  vi.mocked(flowLimitLines).mockReturnValue(["LIMIT LINE"]);
  outcomeIs({ mode: "audit", limits: LIMITS });
});

describe("queue lanes-ready: the report functions get the limits and print what they return", () => {
  it("passes the figures to the row report, and the report with the mode to the line report", async () => {
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(flowLimitRows).toHaveBeenCalledWith(LIMITS);
    expect(flowLimitLines).toHaveBeenCalledWith(UNDER_REPORT, "audit");
    expect(session.out().startsWith(READY_LINE)).toBe(true);
    expect(session.out().endsWith("LIMIT LINE\n")).toBe(true);
  });

  it("passes enforce through to the line report when the rule is enforced", async () => {
    outcomeIs({ mode: "enforce", limits: LIMITS });
    const session = run();
    await session.exit();
    expect(flowLimitLines).toHaveBeenCalledWith(UNDER_REPORT, "enforce");
  });

  it("reads the limits for this run, as of the clock", async () => {
    const session = run();
    await session.exit();
    expect(flowLimitsOutcome).toHaveBeenCalledWith(session.context);
  });
});

describe("queue lanes-ready: audit never refuses", () => {
  it("exits 0 in audit when the report says a limit is at or over, and still lists the ready items", async () => {
    vi.mocked(flowLimitRows).mockReturnValue(AT_REPORT);
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(session.out().startsWith(READY_LINE)).toBe(true);
  });

  it("names a limit that could not be read, and exits 0 in audit", async () => {
    outcomeIs({
      mode: "audit",
      error:
        ".claude/guardrails.yaml is missing. Restore it from git, then rerun.",
    });
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(session.out()).toContain(
      "Flow limits not read: .claude/guardrails.yaml is missing. Restore it from git, then rerun.",
    );
    expect(flowLimitRows).not.toHaveBeenCalled();
  });
});

describe("queue lanes-ready: enforce refuses at a limit, and when a limit cannot be read", () => {
  it("exits 1 in enforce when the report says a limit is at or over, and still lists the ready items", async () => {
    outcomeIs({ mode: "enforce", limits: LIMITS });
    vi.mocked(flowLimitRows).mockReturnValue(AT_REPORT);
    const session = run();
    expect(await session.exit()).toBe(1);
    expect(session.out().startsWith(READY_LINE)).toBe(true);
  });

  it("exits 0 in enforce when the report says every figure is under", async () => {
    outcomeIs({ mode: "enforce", limits: LIMITS });
    expect(await run().exit()).toBe(0);
  });

  it("exits 1 in enforce when a limit could not be read, failing closed", async () => {
    outcomeIs({
      mode: "enforce",
      error: "gh could not list the pull requests: boom.",
    });
    expect(await run().exit()).toBe(1);
  });
});

describe("queue lanes-ready: an unreadable guardrail inventory fails closed", () => {
  const FIX =
    ".claude/guardrails.yaml is missing. Restore it from git, then rerun.";

  it("exits 1 naming the inventory's fix, and lists nothing", async () => {
    vi.mocked(flowLimitsOutcome).mockRejectedValue(new QueueError(FIX));
    const session = run();
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(`${FIX}\n`);
    expect(session.out()).toBe("");
  });
});

describe("queue lanes-ready: the flow limits under --json", () => {
  it("gives the mode with the report's own fields, under flowLimits", async () => {
    vi.mocked(flowLimitRows).mockReturnValue(AT_REPORT);
    const session = run({ json: true });
    expect(await session.exit()).toBe(0);
    expect(JSON.parse(session.out()).flowLimits).toEqual({
      mode: "audit",
      ...AT_REPORT,
    });
  });

  it("gives the read's error in place of the figures when a limit cannot be read", async () => {
    outcomeIs({ mode: "audit", error: "boom" });
    const session = run({ json: true });
    await session.exit();
    expect(JSON.parse(session.out()).flowLimits).toEqual({
      mode: "audit",
      error: "boom",
    });
  });
});
