import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { readyLanesOf } from "./lanes-next-lead-ready.js";

// The graph builder, the ranking, the lanes-ready queue, bd's priorities and the products of the graph are mocked
// (ADR 0098): this spec checks what the reader hands each one and how it orders the product lanes, not what those
// units answer. The open issues come in from the pass that read them, so GitHub is never read here.
const mocks = vi.hoisted(() => ({
  buildWorkGraph: vi.fn(),
  readRanking: vi.fn(),
  lanesReady: vi.fn(),
  readyOrder: vi.fn(),
  topProductOf: vi.fn(),
  bdPriorities: vi.fn(),
  productsOf: vi.fn(),
  laneOf: vi.fn(),
}));

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWorkGraph: mocks.buildWorkGraph,
  readRanking: mocks.readRanking,
}));
vi.mock("../queue/index.js", () => ({
  lanesReady: mocks.lanesReady,
  readyOrder: mocks.readyOrder,
  topProductOf: mocks.topProductOf,
}));
vi.mock("./queue-bd.js", () => ({ bdPriorities: mocks.bdPriorities }));
vi.mock("./queue-lanes-ready.js", () => ({ productsOf: mocks.productsOf }));
vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  laneOf: mocks.laneOf,
}));

/** The open issues, each with the lane the mocked placement gives it; an issue not listed has no lane. */
function issuesIn(lanes: Record<number, string>) {
  mocks.laneOf.mockImplementation((number: number) => lanes[number]);
  return Object.keys(lanes).map((number) => ({
    number: Number(number),
    state: "open" as const,
    labels: [],
    body: "",
    blockedBy: [],
  }));
}

/** The ready items of each lane, as lanesReady returns them; a lane not listed has none. */
function readyItems(ready: Record<string, number[]>) {
  mocks.lanesReady.mockImplementation((lane: string) =>
    (ready[lane] ?? []).map((number) => ({ number })),
  );
}

const context = () =>
  contextWith({
    runner: { run: vi.fn() },
    root: () => Promise.resolve("/repo"),
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.buildWorkGraph.mockReturnValue({ edges: [], nodes: new Map() });
  mocks.bdPriorities.mockResolvedValue(new Map());
  mocks.readRanking.mockResolvedValue(null);
  mocks.productsOf.mockReturnValue(new Map());
  mocks.laneOf.mockReturnValue(undefined);
  mocks.readyOrder.mockReturnValue(() => 0);
  mocks.lanesReady.mockReturnValue([]);
  mocks.topProductOf.mockReturnValue(undefined);
});

describe("readyLanesOf: which product lanes are ready", () => {
  it("lists only the product lanes with ready work, and leaves out a topic lane", async () => {
    const issues = issuesIn({
      1: "product-backup",
      2: "product-portal",
      3: "product-empty",
      4: "plan18-graph",
    });
    readyItems({ "product-backup": [5], "product-portal": [3] });
    const { lanes } = await readyLanesOf(context(), "/repo", issues);
    expect([...lanes].sort()).toEqual(["product-backup", "product-portal"]);
  });

  it("orders the lanes by the order of their first ready items", async () => {
    const issues = issuesIn({ 1: "product-backup", 2: "product-portal" });
    readyItems({ "product-backup": [5], "product-portal": [3] });
    mocks.readyOrder.mockReturnValue(
      (a: { number: number }, b: { number: number }) => a.number - b.number,
    );
    const { lanes } = await readyLanesOf(context(), "/repo", issues);
    expect(lanes).toEqual(["product-portal", "product-backup"]);
  });

  it("gives no lanes when no product lane is open", async () => {
    const issues = issuesIn({ 4: "plan18-graph" });
    const { lanes } = await readyLanesOf(context(), "/repo", issues);
    expect(lanes).toEqual([]);
  });

  it("builds the graph from the issues it was given, and never reads GitHub", async () => {
    const issues = issuesIn({ 1: "product-backup" });
    readyItems({ "product-backup": [1] });
    await readyLanesOf(context(), "/repo", issues);
    expect(mocks.buildWorkGraph).toHaveBeenCalledWith(issues);
  });
});

describe("readyLanesOf: the ranking", () => {
  it("orders by bd priority and names no top product when the repository has no ranking", async () => {
    const issues = issuesIn({ 1: "product-backup" });
    readyItems({ "product-backup": [1] });
    const { top } = await readyLanesOf(context(), "/repo", issues);
    expect(mocks.readyOrder).toHaveBeenCalledWith(false);
    expect(top).toBeUndefined();
    expect(mocks.topProductOf).not.toHaveBeenCalled();
  });

  it("orders by computed priority and names the top product's lane once a ranking exists", async () => {
    const issues = issuesIn({ 1: "product-backup" });
    readyItems({ "product-backup": [1] });
    const ranking = { products: new Map(), capabilities: new Map() };
    mocks.readRanking.mockResolvedValue(ranking);
    mocks.topProductOf.mockReturnValue("backup");
    const { top } = await readyLanesOf(context(), "/repo", issues);
    expect(mocks.topProductOf).toHaveBeenCalledWith(ranking);
    expect(mocks.readyOrder).toHaveBeenCalledWith(true);
    expect(top).toBe("product-backup");
  });

  it("hands the graph, the bd priorities and the ranking to the ready items", async () => {
    const issues = issuesIn({ 1: "product-backup" });
    readyItems({ "product-backup": [1] });
    const priorities = new Map([[1, 0]]);
    mocks.bdPriorities.mockResolvedValue(priorities);
    mocks.buildWorkGraph.mockReturnValue({ edges: ["e"], nodes: new Map() });
    await readyLanesOf(context(), "/repo", issues);
    expect(mocks.lanesReady).toHaveBeenCalledWith(
      "product-backup",
      expect.objectContaining({ edges: ["e"], priorities, ranking: null }),
    );
  });
});
