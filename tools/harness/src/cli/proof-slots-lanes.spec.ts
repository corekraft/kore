import { beforeEach, describe, expect, it, vi } from "vitest";
import { laneOf } from "../lanes/index.js";
import type { IssueInput } from "../plan/index.js";
import { lanesReady, type ReadyItem } from "../queue/index.js";
import { productsOf } from "./queue-lanes-ready.js";
import { positionsOf } from "./proof-slots-lanes.js";

// Factory mocks: the lane placement, the lanes-ready order and the product map are units of their own, so this spec runs only the position mapping.
vi.mock("../lanes/index.js", () => ({ laneOf: vi.fn() }));
vi.mock("../queue/index.js", () => ({ lanesReady: vi.fn() }));
vi.mock("./queue-lanes-ready.js", () => ({ productsOf: vi.fn() }));

const GRAPH = { nodes: new Map(), edges: [] };
const ISSUES: IssueInput[] = [
  {
    number: 11,
    state: "open",
    labels: ["plan18-graph"],
    body: "",
    blockedBy: [],
  },
  {
    number: 12,
    state: "open",
    labels: ["plan18-graph"],
    body: "",
    blockedBy: [],
  },
  { number: 20, state: "open", labels: [], body: "", blockedBy: [] },
];

/** A ready item as lanesReady returns it: every field present, the mapping reads only the number. */
function ready(number: number): ReadyItem {
  return { number, priority: 2, unblocks: 0, class: "standard", score: 0 };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(laneOf).mockImplementation((_number, labels) =>
    labels.includes("plan18-graph") ? "plan18-graph" : undefined,
  );
});

describe("positionsOf: each issue's place in its lane's lanes-ready order", () => {
  it("gives each ready issue its index in its own lane's list", () => {
    vi.mocked(lanesReady).mockImplementation((lane) =>
      lane === "plan18-graph" ? [ready(12), ready(11)] : [],
    );
    const positions = positionsOf(ISSUES, GRAPH, new Map(), null);
    expect(positions.get(12)).toBe(0);
    expect(positions.get(11)).toBe(1);
  });

  it("leaves out an issue that lanes-ready does not list, since it is not ready", () => {
    vi.mocked(lanesReady).mockReturnValue([ready(11)]);
    const positions = positionsOf(ISSUES, GRAPH, new Map(), null);
    expect(positions.has(12)).toBe(false);
  });

  it("asks lanes-ready only for the lanes that place an issue, and leaves out an issue no lane places", () => {
    vi.mocked(lanesReady).mockImplementation((lane) =>
      lane === "plan18-graph" ? [ready(11)] : [],
    );
    const positions = positionsOf(ISSUES, GRAPH, new Map(), null);
    expect(positions.has(20)).toBe(false);
    expect(lanesReady).toHaveBeenCalledTimes(1);
    expect(lanesReady).toHaveBeenCalledWith("plan18-graph", expect.anything());
  });

  it("passes the issues, edges, priorities, ranking and products to lanes-ready", () => {
    const priorities = new Map([[11, 1]]);
    const ranking = null;
    const products = new Map([[11, "product-x"]]);
    vi.mocked(productsOf).mockReturnValue(products);
    vi.mocked(lanesReady).mockReturnValue([]);
    positionsOf(ISSUES, GRAPH, priorities, ranking);
    expect(lanesReady).toHaveBeenCalledWith("plan18-graph", {
      issues: ISSUES,
      edges: GRAPH.edges,
      priorities,
      ranking,
      products,
    });
  });
});
