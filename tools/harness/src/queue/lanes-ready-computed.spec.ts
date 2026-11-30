import { beforeEach, describe, expect, it, vi } from "vitest";
import { laneOf } from "../lanes/index.js";
import type { GraphEdge, IssueInput, Ranking } from "../plan/index.js";
import { lanesReady } from "./lanes-ready.js";
import { classOf, criticalChainOf, scoreOf } from "./priority.js";
import { unblockOf } from "./unblock.js";

// The lane rule, the unblock counter and the computed priority belong to other units (ADR 0098):
// the spec gives each a fixed answer. A lane is read from a `lane:<name>` label here.
vi.mock("../lanes/index.js", () => ({ laneOf: vi.fn() }));
vi.mock("./unblock.js", () => ({ unblockOf: vi.fn() }));
vi.mock("./priority.js", () => ({
  classOf: vi.fn(),
  criticalChainOf: vi.fn(),
  scoreOf: vi.fn(),
}));

const CREATED = "2026-11-01T00:00:00Z";

/** A ranking with one product; the computed step is mocked, so only its presence matters here. */
const RANKING: Ranking = {
  products: new Map([
    ["ship-an-app", { value: 13, timeCriticality: "urgent" }],
  ]),
  capabilities: new Map(),
};

const issue = (
  number: number,
  overrides: Partial<IssueInput> = {},
): IssueInput => ({
  number,
  state: "open",
  labels: ["lane:graph"],
  body: "",
  blockedBy: [],
  assignees: [],
  createdAt: CREATED,
  ...overrides,
});

const edge = (blocker: number, blocked: number): GraphEdge => ({
  blocker,
  blocked,
  kind: "needed-to-build",
  hotFile: false,
});

/** The dependents the mocked counter reports for each item; an item not named has none. */
function dependentsOf(counts: Record<number, number[]>) {
  vi.mocked(unblockOf).mockImplementation((item) => ({
    dependents: new Set(counts[item] ?? []),
    ready: new Set(),
  }));
}

const numbers = (items: { number: number }[]) =>
  items.map((item) => item.number);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(laneOf).mockImplementation((_number, labels) =>
    labels.find((label) => label.startsWith("lane:"))?.slice("lane:".length),
  );
  dependentsOf({});
  vi.mocked(criticalChainOf).mockReturnValue(new Set());
  vi.mocked(classOf).mockImplementation((_unblocks, onChain) =>
    onChain ? "expedite" : "standard",
  );
  vi.mocked(scoreOf).mockReturnValue(0);
});

describe("lanesReady: computed priority, once a ranking exists", () => {
  it("sorts an expedite item before a standard one, whatever their score and bd priority", () => {
    vi.mocked(criticalChainOf).mockReturnValue(new Set([2]));
    dependentsOf({ 1: [10, 11] });
    vi.mocked(scoreOf).mockImplementation((dependents) => dependents.size * 10);
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2)],
      edges: [],
      priorities: new Map([
        [1, 0],
        [2, 2],
      ]),
      ranking: RANKING,
    });
    expect(numbers(items)).toEqual([2, 1]);
  });

  it("orders standard items by score, the highest first, and ignores bd priority", () => {
    dependentsOf({ 1: [10], 2: [20, 21] });
    vi.mocked(scoreOf).mockImplementation((dependents) => dependents.size * 10);
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2), issue(3)],
      edges: [],
      priorities: new Map([
        [1, 2],
        [2, 2],
        [3, 0],
      ]),
      ranking: RANKING,
    });
    expect(numbers(items)).toEqual([2, 1, 3]);
  });

  it("breaks a score tie by unblock count, then by age", () => {
    dependentsOf({ 2: [20] });
    vi.mocked(scoreOf).mockReturnValue(13);
    const items = lanesReady("graph", {
      issues: [
        issue(1, { createdAt: "2026-11-05T00:00:00Z" }),
        issue(2, { createdAt: "2026-11-09T00:00:00Z" }),
        issue(3, { createdAt: "2026-11-02T00:00:00Z" }),
      ],
      edges: [],
      priorities: new Map(),
      ranking: RANKING,
    });
    expect(numbers(items)).toEqual([2, 3, 1]);
  });
});

describe("lanesReady: computed fields, once a ranking exists", () => {
  it("reports each item's class and score, computed from the chain and the products it is given", () => {
    const products = new Map([[1, "ship-an-app"]]);
    const edges = [edge(1, 2)];
    vi.mocked(criticalChainOf).mockReturnValue(new Set([2]));
    dependentsOf({ 1: [2] });
    vi.mocked(scoreOf).mockImplementation((dependents) => dependents.size * 13);
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2, { blockedBy: [1] })],
      edges,
      priorities: new Map(),
      ranking: RANKING,
      products,
    });
    expect(criticalChainOf).toHaveBeenCalledWith({
      ranking: RANKING,
      edges,
      products,
      open: new Set([1, 2]),
    });
    expect(items.map((item) => [item.number, item.class, item.score])).toEqual([
      [1, "standard", 13],
    ]);
  });
});

describe("lanesReady: no ranking yet", () => {
  it("keeps the bd-priority order, reports every item standard with score 0, and computes nothing", () => {
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2)],
      edges: [],
      priorities: new Map([
        [1, 2],
        [2, 0],
      ]),
      ranking: null,
    });
    expect(items.map((item) => [item.number, item.class, item.score])).toEqual([
      [2, "standard", 0],
      [1, "standard", 0],
    ]);
    expect(criticalChainOf).not.toHaveBeenCalled();
    expect(scoreOf).not.toHaveBeenCalled();
  });
});
