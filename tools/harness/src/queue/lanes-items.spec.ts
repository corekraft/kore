import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphEdge, IssueInput, Ranking } from "../plan/index.js";
import { itemsOf } from "./lanes-ready.js";
import { unblockOf } from "./unblock.js";
import { classOf, criticalChainOf, scoreOf } from "./priority.js";

// The class and score come from the ranking's own rules, which priority.ts specs (ADR 0098): this
// spec gives them fixed answers, so it tests only what itemsOf does with them. The unblock counter
// is another unit's too, so its dependents are fixed here as well.
vi.mock("./priority.js", () => ({
  classOf: vi.fn(),
  criticalChainOf: vi.fn(),
  scoreOf: vi.fn(),
}));
vi.mock("./unblock.js", () => ({ unblockOf: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(classOf).mockReturnValue("standard");
  vi.mocked(criticalChainOf).mockReturnValue(new Set<number>());
  vi.mocked(scoreOf).mockReturnValue(0);
});

const issue = (
  number: number,
  overrides: Partial<IssueInput> = {},
): IssueInput => ({
  number,
  state: "open",
  labels: ["plan18-graph"],
  body: "",
  blockedBy: [],
  createdAt: "2026-11-02T00:00:00Z",
  ...overrides,
});

const RANKING: Ranking = {
  products: new Map([
    ["ship-an-app", { value: 13, timeCriticality: "urgent" }],
  ]),
  capabilities: new Map(),
};

describe("itemsOf", () => {
  it("gives every open issue its item, whether or not it is ready, and no closed issue one", () => {
    const edges: GraphEdge[] = [
      { blocker: 2, blocked: 1, kind: "needed-to-build", hotFile: false },
    ];
    const items = itemsOf({
      issues: [
        issue(1),
        issue(2, { assignees: ["someone"] }),
        issue(3, { state: "closed" }),
      ],
      edges,
      priorities: new Map([[1, 0]]),
    });
    expect([...items.keys()].sort((a, b) => a - b)).toEqual([1, 2]);
    expect(items.get(1)).toEqual({
      number: 1,
      priority: 0,
      unblocks: 0,
      class: "standard",
      score: 0,
      createdAt: "2026-11-02T00:00:00Z",
    });
  });

  it("takes the default priority for an issue bd does not list, and counts the open items it unblocks", () => {
    const edges: GraphEdge[] = [
      { blocker: 1, blocked: 2, kind: "needed-to-build", hotFile: false },
    ];
    vi.mocked(unblockOf).mockImplementation((number) => ({
      dependents: new Set(number === 1 ? [2] : []),
      ready: new Set<number>(),
    }));
    const items = itemsOf({
      issues: [issue(1), issue(2, { blockedBy: [1] })],
      edges,
      priorities: new Map(),
    });
    expect(unblockOf).toHaveBeenCalledWith(1, {
      edges,
      open: new Set([1, 2]),
    });
    expect(items.get(1)).toMatchObject({ priority: 2, unblocks: 1 });
    expect(items.get(2)).toMatchObject({ priority: 2, unblocks: 0 });
  });
});

describe("itemsOf, by the ranking", () => {
  it("classes and scores each issue by the ranking, once the repository has one", () => {
    const products = new Map([[1, "ship-an-app"]]);
    vi.mocked(criticalChainOf).mockReturnValue(new Set([1]));
    vi.mocked(classOf).mockReturnValue("expedite");
    vi.mocked(scoreOf).mockReturnValue(42);
    const items = itemsOf({
      issues: [issue(1)],
      edges: [],
      priorities: new Map(),
      ranking: RANKING,
      products,
    });
    expect(items.get(1)).toMatchObject({ class: "expedite", score: 42 });
    expect(criticalChainOf).toHaveBeenCalledWith({
      ranking: RANKING,
      edges: [],
      products,
      open: new Set([1]),
    });
    expect(classOf).toHaveBeenCalledWith(0, true);
    expect(scoreOf).toHaveBeenCalledWith(new Set<number>(), RANKING, products);
  });

  it("gives standard and zero, and calls no ranking rule, when there is no ranking", () => {
    const items = itemsOf({
      issues: [issue(1)],
      edges: [],
      priorities: new Map(),
    });
    expect(items.get(1)).toMatchObject({ class: "standard", score: 0 });
    expect(classOf).not.toHaveBeenCalled();
    expect(scoreOf).not.toHaveBeenCalled();
  });
});
