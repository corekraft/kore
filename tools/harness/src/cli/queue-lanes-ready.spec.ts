import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GraphBuildError,
  GraphReadError,
  buildWorkGraph,
  readGraphIssues,
  type GraphEdge,
  type GraphNode,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import { lanesReady, type ReadyItem } from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";
import { repoName } from "./queue-gh.js";

// The graph reader, graph builder, ready rule, bd read and repository lookup are each another
// unit's (ADR 0098): the spec fixes what each returns and checks what the command passes to it.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readGraphIssues: vi.fn(),
  buildWorkGraph: vi.fn(),
}));
vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  lanesReady: vi.fn(),
}));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));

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
const PRIORITIES = new Map([[4, 0]]);
const READY: ReadyItem[] = [
  { number: 4, priority: 0, unblocks: 2, createdAt: "2026-11-02T00:00:00Z" },
];

function run(options: { operand?: string; json?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const context = contextWith(
    {
      runner,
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
  vi.mocked(lanesReady).mockReturnValue(READY);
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
    });
    expect(session.out()).toBe(
      "#4 priority 0 unblocks 2 since 2026-11-02T00:00:00Z\n",
    );
  });

  it("prints the ready items as one JSON object under --json", async () => {
    const session = run({ operand: "plan18-graph", json: true });
    await session.exit();
    expect(session.out()).toBe(
      `${JSON.stringify({ lane: "plan18-graph", ready: READY })}\n`,
    );
  });

  it("says the lane has no ready items, and lists none under --json", async () => {
    vi.mocked(lanesReady).mockReturnValue([]);
    const text = run({ operand: "plan18-graph" });
    await text.exit();
    expect(text.out()).toBe("No ready items in lane plan18-graph.\n");
    const json = run({ operand: "plan18-graph", json: true });
    await json.exit();
    expect(json.out()).toBe(
      `${JSON.stringify({ lane: "plan18-graph", ready: [] })}\n`,
    );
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
