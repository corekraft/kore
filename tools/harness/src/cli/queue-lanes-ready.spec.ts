import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GraphBuildError,
  GraphReadError,
  RankingError,
  buildWorkGraph,
  readGraphIssues,
  readRanking,
  type GraphEdge,
  type GraphNode,
  type IssueInput,
  type Ranking,
  type WorkGraph,
} from "../plan/index.js";
import {
  flowLimitLines,
  flowLimitRows,
  lanesReady,
  type FlowLimitReport,
  type ReadyItem,
} from "../queue/index.js";
import type { FlowLimits } from "../flow/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
import { flowLimitsOutcome } from "./queue-flow-limits.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";
import { repoName } from "./queue-gh.js";

// The graph reader, graph builder, ready rule, ranking read, bd read and repository lookup are
// each another unit's (ADR 0098): the spec fixes what each returns and checks what the command
// passes to it.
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
const GRAPH: WorkGraph = { nodes: new Map<number, GraphNode>(), edges: EDGES };
const NODE: GraphNode = {
  number: 4,
  state: "open",
  shape: undefined,
  product: undefined,
  files: [],
  ownerAction: false,
  spec: false,
};
const PRIORITIES = new Map([[4, 0]]);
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
const RANKING: Ranking = {
  products: new Map([
    ["ship-an-app", { value: 13, timeCriticality: "urgent" }],
  ]),
  capabilities: new Map(),
};
const UNDER: FlowLimits = {
  lanes: [],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 1, limit: 6, binds: false, flags: ["app-flags"] },
  proofCapacity: { proofsInWindow: 0, perWeek: null },
  provisional: true,
};
/** What the row report returns for the figures under: the report the command passes to the line report. */
const UNDER_REPORT: FlowLimitReport = {
  rows: [],
  laneCount: 0,
  atLimit: false,
};
const READY_LINE = "#4 priority 0 unblocks 2 since 2026-11-02T00:00:00Z\n";

function run(options: { operand?: string; json?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const fs = {
    readFile: vi.fn(),
    writeFile: vi.fn(),
    createFile: vi.fn(),
    appendFile: vi.fn(),
  };
  const context = contextWith(
    {
      runner,
      fs,
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    {},
    options.json ?? false,
    options.operand,
  );
  return {
    exit: () => lanesReadyCommand.run(context),
    runner,
    fs,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
  vi.mocked(bdPriorities).mockResolvedValue(PRIORITIES);
  vi.mocked(readRanking).mockResolvedValue(null);
  vi.mocked(lanesReady).mockReturnValue(READY);
  vi.mocked(flowLimitRows).mockReturnValue(UNDER_REPORT);
  vi.mocked(flowLimitLines).mockReturnValue(["LIMIT LINE"]);
  vi.mocked(flowLimitsOutcome).mockResolvedValue({
    mode: "audit",
    limits: UNDER,
  });
});

describe("queue lanes-ready", () => {
  it("reads the open issues, their edges and bd's priorities, then lists the lane's ready items", async () => {
    const session = run({ operand: "plan18-graph" });
    expect(await session.exit()).toBe(0);
    expect(readGraphIssues).toHaveBeenCalledWith(
      session.runner,
      "corekraft/kore",
      {
        kind: "open",
      },
    );
    expect(buildWorkGraph).toHaveBeenCalledWith(ISSUES);
    expect(bdPriorities).toHaveBeenCalledWith(session.runner, "/repo");
    expect(lanesReady).toHaveBeenCalledWith("plan18-graph", {
      issues: ISSUES,
      edges: EDGES,
      priorities: PRIORITIES,
      ranking: null,
      products: new Map(),
    });
    expect(session.out().startsWith(READY_LINE)).toBe(true);
    expect(flowLimitLines).toHaveBeenCalledWith(UNDER_REPORT, "audit");
    expect(session.out().endsWith("LIMIT LINE\n")).toBe(true);
  });

  it("prints the ready items and the flow limits as one JSON object under --json", async () => {
    const session = run({ operand: "plan18-graph", json: true });
    await session.exit();
    expect(JSON.parse(session.out())).toEqual({
      lane: "plan18-graph",
      ready: READY,
      flowLimits: { mode: "audit", ...UNDER_REPORT },
    });
    expect(flowLimitRows).toHaveBeenCalledWith(UNDER);
  });
});

describe("queue lanes-ready: the ranking", () => {
  it("reads the repository's ranking and each open issue's product, and passes both to the ready rule", async () => {
    vi.mocked(readRanking).mockResolvedValue(RANKING);
    vi.mocked(buildWorkGraph).mockReturnValue({
      nodes: new Map<number, GraphNode>([
        [4, { ...NODE, number: 4, product: "ship-an-app" }],
      ]),
      edges: EDGES,
    });
    const session = run({ operand: "plan18-graph" });
    await session.exit();
    expect(readRanking).toHaveBeenCalledWith(
      expect.objectContaining({ fs: session.fs }),
    );
    expect(lanesReady).toHaveBeenCalledWith("plan18-graph", {
      issues: ISSUES,
      edges: EDGES,
      priorities: PRIORITIES,
      ranking: RANKING,
      products: new Map([[4, "ship-an-app"]]),
    });
  });

  it("prints each ready item's class and score under --json", async () => {
    const expedite: ReadyItem[] = [
      { ...READY[0]!, class: "expedite", score: 26 },
    ];
    vi.mocked(lanesReady).mockReturnValue(expedite);
    const session = run({ operand: "plan18-graph", json: true });
    await session.exit();
    expect(JSON.parse(session.out())).toMatchObject({
      lane: "plan18-graph",
      ready: [expect.objectContaining({ class: "expedite", score: 26 })],
    });
  });

  it("writes nothing while it reads the ranking", async () => {
    vi.mocked(readRanking).mockResolvedValue(RANKING);
    const session = run({ operand: "plan18-graph" });
    await session.exit();
    expect(session.fs.writeFile).not.toHaveBeenCalled();
    expect(session.fs.createFile).not.toHaveBeenCalled();
    expect(session.fs.appendFile).not.toHaveBeenCalled();
    expect(session.runner.run).not.toHaveBeenCalled();
  });
});

describe("queue lanes-ready: no ranking and the lane's empty list", () => {
  it("says the lane has no ready items, and lists none under --json", async () => {
    vi.mocked(lanesReady).mockReturnValue([]);
    const text = run({ operand: "plan18-graph" });
    await text.exit();
    expect(
      text.out().startsWith("No ready items in lane plan18-graph.\n"),
    ).toBe(true);
    const json = run({ operand: "plan18-graph", json: true });
    await json.exit();
    expect(JSON.parse(json.out())).toMatchObject({
      lane: "plan18-graph",
      ready: [],
    });
  });
});

describe("queue lanes-ready failures", () => {
  it("refuses a run with no lane, naming the usage, and reads nothing", async () => {
    const session = run();
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(
      "Missing lane. Run `harness queue lanes-ready <lane>`, such as `harness queue lanes-ready plan18-graph`.\n",
    );
    expect(readGraphIssues).not.toHaveBeenCalled();
  });

  it("names an invalid ranking file with each problem and its fix, exits 1, and lists nothing", async () => {
    const message =
      "ranking docs/domains/ranking.yaml is not usable:\n- products.ship-an-app.value is 4; use one of 1, 2, 3, 5, 8, 13";
    vi.mocked(readRanking).mockRejectedValue(new RankingError(message));
    const session = run({ operand: "plan18-graph" });
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(`${message}\n`);
    expect(lanesReady).not.toHaveBeenCalled();
  });

  it("names a graph read that failed, and exits 1", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError("gh could not read the open issues: boom."),
    );
    const session = run({ operand: "plan18-graph" });
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe("gh could not read the open issues: boom.\n");
    expect(bdPriorities).not.toHaveBeenCalled();
  });

  it("names a graph the planner cannot build, and exits 1", async () => {
    vi.mocked(buildWorkGraph).mockImplementation(() => {
      throw new GraphBuildError(
        "Issue #4 carries 2 shape labels. Keep exactly one.",
      );
    });
    const session = run({ operand: "plan18-graph" });
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(
      "Issue #4 carries 2 shape labels. Keep exactly one.\n",
    );
  });

  it("lets a programming fault from the graph builder propagate, not as a refusal", async () => {
    vi.mocked(buildWorkGraph).mockImplementation(() => {
      throw new TypeError("Cannot read properties of undefined");
    });
    const session = run({ operand: "plan18-graph" });
    await expect(session.exit()).rejects.toThrow(TypeError);
    expect(session.err()).toBe("");
  });

  it("names a bd read that failed, and exits 1", async () => {
    vi.mocked(bdPriorities).mockRejectedValue(
      new QueueError("bd list failed in bd database /repo/.beads: boom"),
    );
    const session = run({ operand: "plan18-graph" });
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(
      "bd list failed in bd database /repo/.beads: boom\n",
    );
  });

  it("puts the error in a JSON object on stderr under --json", async () => {
    vi.mocked(bdPriorities).mockRejectedValue(new QueueError("boom"));
    const session = run({ operand: "plan18-graph", json: true });
    expect(await session.exit()).toBe(1);
    expect(session.err()).toBe(`${JSON.stringify({ error: "boom" })}\nboom\n`);
  });
});
