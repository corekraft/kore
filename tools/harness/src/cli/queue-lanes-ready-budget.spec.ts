import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildWorkGraph,
  criticalPathOf,
  readGraphIssues,
  readRanking,
  type GraphNode,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import {
  flowLimitLines,
  flowLimitRows,
  lanesReady,
  type ReadyItem,
} from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import {
  criticalFirstFor,
  factoryBudgetFor,
  factoryBudgetLine,
  type FactoryBudget,
} from "./queue-factory-budget.js";
import { flowLimitsOutcome } from "./queue-flow-limits.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readGraphIssues: vi.fn(),
  buildWorkGraph: vi.fn(),
  criticalPathOf: vi.fn(),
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
vi.mock("./queue-factory-budget.js", () => ({
  criticalFirstFor: vi.fn(),
  factoryBudgetFor: vi.fn(),
  factoryBudgetLine: vi.fn(),
}));

const ISSUES: IssueInput[] = [
  { number: 4, state: "open", labels: [], body: "", blockedBy: [] },
];
const READY: ReadyItem[] = [
  { number: 4, priority: 0, unblocks: 2, class: "standard", score: 0 },
];

function run(options: { operand: string; json?: boolean }) {
  const out: string[] = [];
  const context = contextWith(
    {
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
    },
    {},
    options.json ?? false,
    options.operand,
  );
  return {
    exit: () => lanesReadyCommand.run(context),
    out: () => out.join(""),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(buildWorkGraph).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(readRanking).mockResolvedValue(null);
  vi.mocked(lanesReady).mockReturnValue(READY);
  vi.mocked(criticalFirstFor).mockImplementation(async (_c, _r, ready) => [
    ...ready,
  ]);
  vi.mocked(flowLimitRows).mockReturnValue({
    rows: [],
    laneCount: 0,
    atLimit: false,
  });
  vi.mocked(flowLimitLines).mockReturnValue(["LIMIT LINE"]);
  vi.mocked(flowLimitsOutcome).mockResolvedValue({
    mode: "audit",
    limits: {} as never,
  });
});

describe("queue lanes-ready: the factory budget", () => {
  const budget: FactoryBudget = {
    mode: "enforce",
    inFlight: 2,
    factory: 1,
    share: 0.5,
    limit: 0.3,
    kept: [],
    refused: [4],
  };

  beforeEach(() => {
    vi.mocked(factoryBudgetFor).mockResolvedValue(budget);
    vi.mocked(factoryBudgetLine).mockReturnValue("BUDGET LINE");
  });

  it("lists only the tickets the budget keeps, then the budget line", async () => {
    const session = run({ operand: "plan18-graph" });

    expect(await session.exit()).toBe(0);
    expect(factoryBudgetFor).toHaveBeenCalledWith(expect.anything(), "/repo", {
      issues: ISSUES,
      ready: READY,
      record: false,
    });
    expect(session.out()).toBe(
      "No ready items in lane plan18-graph.\nBUDGET LINE\nLIMIT LINE\n",
    );
  });

  it("still lists a ticket it would refuse in audit, beside the budget line", async () => {
    vi.mocked(factoryBudgetFor).mockResolvedValue({
      ...budget,
      mode: "audit",
      kept: READY,
    });
    const session = run({ operand: "plan18-graph" });

    expect(await session.exit()).toBe(0);
    expect(session.out()).toBe(
      "#4 priority 0 unblocks 2 since unknown\nBUDGET LINE\nFactory budget not recorded: this run appended no guard.audit or guard.pass event. Run it with --record to record the audit window's warnings and passes.\nLIMIT LINE\n",
    );
  });

  it("carries the share, the limit and the refused tickets under --json", async () => {
    const session = run({ operand: "plan18-graph", json: true });
    await session.exit();

    expect(JSON.parse(session.out())).toMatchObject({
      ready: [],
      factoryBudget: {
        mode: "enforce",
        inFlight: 2,
        factory: 1,
        share: 0.5,
        limit: 0.3,
        refused: [4],
      },
    });
    expect(JSON.parse(session.out()).factoryBudget).not.toHaveProperty("kept");
  });
});

const FACTORY_TICKET: IssueInput = {
  number: 5,
  state: "open",
  labels: ["product-factory"],
  body: "",
  blockedBy: [],
};
const CRITICAL_PRODUCT: IssueInput = {
  number: 6,
  state: "open",
  labels: ["product-ship-an-app"],
  body: "",
  blockedBy: [],
};
const DEPENDENT_PRODUCT: IssueInput = {
  number: 7,
  state: "open",
  labels: ["product-ship-an-app"],
  body: "",
  blockedBy: [6],
};
const GRAPH_ISSUES = [FACTORY_TICKET, CRITICAL_PRODUCT, DEPENDENT_PRODUCT];

const graphNode = (issue: IssueInput): GraphNode => ({
  number: issue.number,
  state: issue.state,
  shape: undefined,
  product: issue.labels
    .find((label) => label.startsWith("product-"))
    ?.slice("product-".length),
  files: [],
  ownerAction: false,
  spec: false,
});
const GRAPH: WorkGraph = {
  nodes: new Map(GRAPH_ISSUES.map((issue) => [issue.number, graphNode(issue)])),
  edges: [{ blocker: 6, blocked: 7, kind: "needed-to-build", hotFile: false }],
};
const graphWith = (issues: IssueInput[]): WorkGraph => ({
  nodes: new Map(issues.map((issue) => [issue.number, graphNode(issue)])),
  edges: [],
});
const NONE_PRODUCT: IssueInput = {
  ...CRITICAL_PRODUCT,
  labels: ["product-none"],
};
const item = (number: number): ReadyItem => ({
  number,
  priority: 2,
  unblocks: 0,
  class: "standard",
  score: 0,
});

describe("queue lanes-ready: the critical-path order", () => {
  beforeEach(() => {
    vi.mocked(readGraphIssues).mockResolvedValue(GRAPH_ISSUES);
    vi.mocked(buildWorkGraph).mockReturnValue(GRAPH);
    vi.mocked(criticalPathOf).mockReturnValue({
      tickets: [6, 7],
      proofTail: 0,
    });
    vi.mocked(lanesReady).mockReturnValue([item(5), item(6)]);
  });

  it("hands the ready tickets, their labels and the critical product tickets to the ordering, and lists what it returns", async () => {
    vi.mocked(criticalFirstFor).mockResolvedValue([item(6), item(5)]);
    const session = run({ operand: "plan18-graph" });

    expect(await session.exit()).toBe(0);
    expect(criticalFirstFor).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      [item(5), item(6)],
      new Map(GRAPH_ISSUES.map(({ number, labels }) => [number, labels])),
      new Set([6, 7]),
    );
    expect(session.out()).toBe(
      "#6 priority 2 unblocks 0 since unknown\n#5 priority 2 unblocks 0 since unknown\nLIMIT LINE\n",
    );
  });

  it("does not order a lane with fewer than two ready tickets", async () => {
    vi.mocked(lanesReady).mockReturnValue([item(6)]);
    const session = run({ operand: "plan18-graph" });

    await session.exit();
    expect(criticalFirstFor).not.toHaveBeenCalled();
    expect(session.out()).toBe(
      "#6 priority 2 unblocks 0 since unknown\nLIMIT LINE\n",
    );
  });

  it("does not count a product-none ticket on the critical path as a product", async () => {
    vi.mocked(buildWorkGraph).mockReturnValue(
      graphWith([FACTORY_TICKET, NONE_PRODUCT, DEPENDENT_PRODUCT]),
    );
    await run({ operand: "plan18-graph" }).exit();

    expect(criticalFirstFor).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      [item(5), item(6)],
      expect.anything(),
      new Set([7]),
    );
  });

  it("does not order when the only critical-path ticket has no product", async () => {
    vi.mocked(buildWorkGraph).mockReturnValue(
      graphWith([FACTORY_TICKET, NONE_PRODUCT]),
    );
    vi.mocked(criticalPathOf).mockReturnValue({ tickets: [6], proofTail: 0 });
    await run({ operand: "plan18-graph" }).exit();

    expect(criticalFirstFor).not.toHaveBeenCalled();
  });

  it("does not order when the graph has no critical-path product ticket", async () => {
    vi.mocked(criticalPathOf).mockReturnValue(undefined);
    const session = run({ operand: "plan18-graph" });

    await session.exit();
    expect(criticalFirstFor).not.toHaveBeenCalled();
    expect(session.out()).toBe(
      "#5 priority 2 unblocks 0 since unknown\n#6 priority 2 unblocks 0 since unknown\nLIMIT LINE\n",
    );
  });
});
