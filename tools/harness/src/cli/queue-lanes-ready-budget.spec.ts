import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildWorkGraph,
  readGraphIssues,
  readRanking,
  type IssueInput,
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
      "#4 priority 0 unblocks 2 since unknown\nBUDGET LINE\nLIMIT LINE\n",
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
