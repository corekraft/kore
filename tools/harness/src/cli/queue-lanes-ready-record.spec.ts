import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildWorkGraph,
  criticalPathOf,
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

const AUDIT: FactoryBudget = {
  mode: "audit",
  inFlight: 2,
  factory: 1,
  share: 0.5,
  limit: 0.3,
  kept: READY,
  refused: [],
};

function run(options: { operand: string; record?: boolean }) {
  const out: string[] = [];
  const context = contextWith(
    {
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
    },
    options.record === true ? { record: true } : {},
    false,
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
  vi.mocked(criticalPathOf).mockReturnValue(undefined);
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
  vi.mocked(factoryBudgetFor).mockResolvedValue(AUDIT);
  vi.mocked(factoryBudgetLine).mockReturnValue("BUDGET LINE");
});

describe("queue lanes-ready records the factory budget only with --record", () => {
  it("says in audit that nothing was recorded, and names --record, on a plain run", async () => {
    const session = run({ operand: "plan18-graph" });

    expect(await session.exit()).toBe(0);
    expect(session.out()).toBe(
      "#4 priority 0 unblocks 2 since unknown\nBUDGET LINE\nFactory budget not recorded: this run appended no guard.audit or guard.pass event. Run it with --record to record the audit window's warnings and passes.\nLIMIT LINE\n",
    );
  });

  it("passes --record to the budget, and says nothing is unrecorded when it is given", async () => {
    const session = run({ operand: "plan18-graph", record: true });

    expect(await session.exit()).toBe(0);
    expect(factoryBudgetFor).toHaveBeenCalledWith(expect.anything(), "/repo", {
      issues: ISSUES,
      ready: READY,
      record: true,
    });
    expect(session.out()).toBe(
      "#4 priority 0 unblocks 2 since unknown\nBUDGET LINE\nLIMIT LINE\n",
    );
  });

  it("does not say the budget went unrecorded in enforce, where nothing is recorded anyway", async () => {
    vi.mocked(factoryBudgetFor).mockResolvedValue({
      ...AUDIT,
      mode: "enforce",
    });
    const session = run({ operand: "plan18-graph" });

    expect(await session.exit()).toBe(0);
    expect(session.out()).not.toContain("not recorded");
  });
});
