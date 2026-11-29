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
  UNBLOCKING_ADVICE,
  lanesReady,
  type ReadyItem,
} from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
import { flowLimitsOutcome } from "./queue-flow-limits.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";
import { repoName } from "./queue-gh.js";

// The flow limits lanes-ready reports (#2228), split from the lane listing's spec for its line limit. The
// readers, the ready rule and the limit read are each another unit's (ADR 0098): these specs check what
// the command prints and what exit code each mode gives.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readGraphIssues: vi.fn(),
  buildWorkGraph: vi.fn(),
  readRanking: vi.fn(),
}));
vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  lanesReady: vi.fn(),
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
const UNDER: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 1, limit: 6, binds: false, flags: ["app-flags"] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};
/** The flow limits with plan18-graph holding the given number of open pull requests, against its limit of 2. */
const WITH_LANE = (open: number): FlowLimits => ({
  ...UNDER,
  lanes: [{ lane: "plan18-graph", open, limit: 2, binds: open >= 2 }],
});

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

const limitsAs = (mode: "audit" | "enforce", limits: FlowLimits) =>
  vi.mocked(flowLimitsOutcome).mockResolvedValue({ mode, limits });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(bdPriorities).mockResolvedValue(new Map([[4, 0]]));
  vi.mocked(readRanking).mockResolvedValue(null);
  vi.mocked(lanesReady).mockReturnValue(READY);
  limitsAs("audit", UNDER);
});

describe("queue lanes-ready: the flow limits are listed after the ready items", () => {
  it("lists each figure after the ready items, and reads the limits for this run", async () => {
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(flowLimitsOutcome).toHaveBeenCalledWith(session.context);
    expect(session.out().startsWith(READY_LINE)).toBe(true);
    expect(session.out()).toContain(
      "Approved but unlanded pull requests: 0 of 4, under the limit",
    );
  });

  it("prints the advice only when a limit is at or over, never when all are under", async () => {
    const under = run();
    await under.exit();
    expect(under.out()).not.toContain(UNBLOCKING_ADVICE);
    limitsAs("audit", WITH_LANE(2));
    const at = run();
    await at.exit();
    expect(at.out()).toContain(UNBLOCKING_ADVICE);
  });

  it("names a lane at its limit with the figure, its count of the limit, and its position", async () => {
    limitsAs("audit", WITH_LANE(2));
    const session = run();
    await session.exit();
    expect(session.out()).toContain(
      "Open pull requests, plan18-graph: 2 of 2, at the limit",
    );
  });
});

describe("queue lanes-ready: audit never refuses", () => {
  it("exits 0 in audit when a lane is over its limit, and still lists the ready items", async () => {
    limitsAs("audit", WITH_LANE(3));
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(session.out()).toContain(
      "Open pull requests, plan18-graph: 3 of 2, over the limit",
    );
    expect(session.out()).toContain(READY_LINE);
  });

  it("names a limit that could not be read, and exits 0 in audit", async () => {
    vi.mocked(flowLimitsOutcome).mockResolvedValue({
      mode: "audit",
      error: "gh could not list the pull requests: boom.",
    });
    const session = run();
    expect(await session.exit()).toBe(0);
    expect(session.out()).toContain(
      "Flow limits not read: gh could not list the pull requests: boom.",
    );
  });
});

describe("queue lanes-ready: enforce refuses at a limit, and when a limit cannot be read", () => {
  it("exits 1 in enforce when a figure is at its limit, and still lists the ready items", async () => {
    limitsAs("enforce", WITH_LANE(2));
    const session = run();
    expect(await session.exit()).toBe(1);
    expect(session.out()).toContain(READY_LINE);
  });

  it("exits 0 in enforce when every figure is under its limit", async () => {
    limitsAs("enforce", UNDER);
    expect(await run().exit()).toBe(0);
  });

  it("exits 1 in enforce when a limit could not be read, failing closed", async () => {
    vi.mocked(flowLimitsOutcome).mockResolvedValue({
      mode: "enforce",
      error: "gh could not list the pull requests: boom.",
    });
    expect(await run().exit()).toBe(1);
  });
});

describe("queue lanes-ready: the flow limits under --json", () => {
  it("gives the mode, each figure's position, the lane count and whether a limit is at or over", async () => {
    limitsAs("audit", WITH_LANE(2));
    const session = run({ json: true });
    expect(await session.exit()).toBe(0);
    const printed = JSON.parse(session.out());
    expect(printed.flowLimits).toMatchObject({
      mode: "audit",
      laneCount: 1,
      atLimit: true,
    });
    expect(printed.flowLimits.rows[0]).toEqual({
      name: "Open pull requests, plan18-graph",
      count: 2,
      limit: 2,
      position: "at",
    });
  });

  it("gives the read's error in place of the figures when a limit cannot be read", async () => {
    vi.mocked(flowLimitsOutcome).mockResolvedValue({
      mode: "audit",
      error: "boom",
    });
    const session = run({ json: true });
    await session.exit();
    expect(JSON.parse(session.out()).flowLimits).toEqual({
      mode: "audit",
      error: "boom",
    });
  });
});

describe("queue lanes-ready: a refused inventory names its fix", () => {
  it("exits 1 and prints the inventory's named fix, listing nothing", async () => {
    vi.mocked(flowLimitsOutcome).mockRejectedValue(
      new QueueError(
        ".claude/guardrails.yaml is missing. Restore it, then rerun.",
      ),
    );
    const session = run();
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(
      ".claude/guardrails.yaml is missing. Restore it, then rerun.\n",
    );
    expect(session.out()).toBe("");
  });
});
