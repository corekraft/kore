import { beforeEach, describe, expect, it, vi } from "vitest";
import { laneOf } from "../lanes/index.js";
import type { GraphEdge, IssueInput } from "../plan/index.js";
import { lanesReady } from "./lanes-ready.js";
import { unblockOf } from "./unblock.js";

// The lane rule and the unblock counter belong to other units (ADR 0098): the spec gives each a
// fixed answer. A lane is read from a `lane:<name>` label here, not from the real placement rule.
vi.mock("../lanes/index.js", () => ({ laneOf: vi.fn() }));
vi.mock("./unblock.js", () => ({ unblockOf: vi.fn() }));

const CREATED = "2026-11-01T00:00:00Z";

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

const edge = (
  blocker: number,
  blocked: number,
  hotFile = false,
): GraphEdge => ({
  blocker,
  blocked,
  kind: "needed-to-build",
  hotFile,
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
});

describe("lanesReady: which items are ready", () => {
  it("lists an open item in the lane with no assignee and no open blocker", () => {
    const items = lanesReady("graph", {
      issues: [issue(1)],
      edges: [],
      priorities: new Map(),
    });
    expect(items).toEqual([
      {
        number: 1,
        priority: 2,
        unblocks: 0,
        class: "standard",
        score: 0,
        createdAt: CREATED,
      },
    ]);
  });

  it("leaves out a closed item, even one with nothing blocking it", () => {
    const items = lanesReady("graph", {
      issues: [issue(1, { state: "closed" })],
      edges: [],
      priorities: new Map(),
    });
    expect(items).toEqual([]);
  });

  it("leaves out an item another lane places", () => {
    const items = lanesReady("graph", {
      issues: [issue(1, { labels: ["lane:backup"] })],
      edges: [],
      priorities: new Map(),
    });
    expect(items).toEqual([]);
  });

  it("leaves out an item that has an assignee", () => {
    const items = lanesReady("graph", {
      issues: [issue(1, { assignees: ["junners"] })],
      edges: [],
      priorities: new Map(),
    });
    expect(items).toEqual([]);
  });

  it("lists an item with no assignee field, since gh did not report one to hold it back", () => {
    const items = lanesReady("graph", {
      issues: [
        {
          number: 1,
          state: "open",
          labels: ["lane:graph"],
          body: "",
          blockedBy: [],
        },
      ],
      edges: [],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([1]);
  });
});

describe("lanesReady: dependency blockers", () => {
  it("leaves out an item that an open dependency blocks", () => {
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2, { blockedBy: [1] })],
      edges: [edge(1, 2)],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([1]);
  });

  it("lists an item whose every blocker is closed", () => {
    const items = lanesReady("graph", {
      issues: [issue(1, { state: "closed" }), issue(2, { blockedBy: [1] })],
      edges: [edge(1, 2)],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([2]);
  });

  it("lists an item whose only open blocker is a hot-file link, since a shared file is not a dependency", () => {
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2, { blockedBy: [1] })],
      edges: [edge(1, 2, true)],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([1, 2]);
  });
});

describe("lanesReady: order", () => {
  it("sorts by bd priority, the lowest number first", () => {
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2), issue(3)],
      edges: [],
      priorities: new Map([
        [1, 2],
        [2, 0],
        [3, 1],
      ]),
    });
    expect(numbers(items)).toEqual([2, 3, 1]);
  });

  it("gives an item with no bd item priority 2, so it sorts among the default-priority items", () => {
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2), issue(3)],
      edges: [],
      priorities: new Map([
        [2, 1],
        [3, 3],
      ]),
    });
    expect(items.map((item) => [item.number, item.priority])).toEqual([
      [2, 1],
      [1, 2],
      [3, 3],
    ]);
  });
});

describe("lanesReady: precedence of the three keys", () => {
  it("orders by bd priority, then unblock count, then age, so a higher priority outranks any unblock count", () => {
    dependentsOf({ 2: [10, 11, 12, 13, 14], 3: [20, 21], 4: [30, 31] });
    const items = lanesReady("graph", {
      issues: [
        issue(1, { createdAt: "2026-11-09T00:00:00Z" }),
        issue(2, { createdAt: "2026-11-08T00:00:00Z" }),
        issue(3, { createdAt: "2026-11-03T00:00:00Z" }),
        issue(4, { createdAt: "2026-11-01T00:00:00Z" }),
        issue(5, { createdAt: "2026-10-15T00:00:00Z" }),
      ],
      edges: [],
      priorities: new Map([[1, 1]]),
    });
    expect(
      items.map((item) => [item.number, item.priority, item.unblocks]),
    ).toEqual([
      [1, 1, 0],
      [2, 2, 5],
      [4, 2, 2],
      [3, 2, 2],
      [5, 2, 0],
    ]);
  });
});

describe("lanesReady: ties", () => {
  it("breaks a priority tie by unblock count, the most first", () => {
    dependentsOf({ 2: [5, 6], 3: [7] });
    const items = lanesReady("graph", {
      issues: [issue(1), issue(2), issue(3)],
      edges: [],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([2, 3, 1]);
    expect(items.map((item) => item.unblocks)).toEqual([2, 1, 0]);
  });

  it("breaks a tie in unblock count by age, the oldest first", () => {
    const items = lanesReady("graph", {
      issues: [
        issue(1, { createdAt: "2026-11-05T00:00:00Z" }),
        issue(2, { createdAt: "2026-11-02T00:00:00Z" }),
      ],
      edges: [],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([2, 1]);
  });

  it("puts an item with no creation time after the items that have one", () => {
    const items = lanesReady("graph", {
      issues: [
        {
          number: 1,
          state: "open",
          labels: ["lane:graph"],
          body: "",
          blockedBy: [],
          assignees: [],
        },
        issue(2),
      ],
      edges: [],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([2, 1]);
  });

  it("breaks a full tie by issue number, the lowest first", () => {
    const items = lanesReady("graph", {
      issues: [issue(9), issue(4)],
      edges: [],
      priorities: new Map(),
    });
    expect(numbers(items)).toEqual([4, 9]);
  });
});

describe("lanesReady: the unblock counter", () => {
  it("asks the counter about each ready item over every edge and the open items", () => {
    const edges = [edge(1, 2), edge(3, 4, true)];
    lanesReady("graph", {
      issues: [issue(1), issue(2, { blockedBy: [1] }), issue(3), issue(4)],
      edges,
      priorities: new Map(),
    });
    expect(unblockOf).toHaveBeenCalledWith(1, {
      edges,
      open: new Set([1, 2, 3, 4]),
    });
  });

  it("reports each item's unblock count as the number of dependents the counter returns", () => {
    dependentsOf({ 1: [2, 3, 4] });
    const [only] = lanesReady("graph", {
      issues: [issue(1)],
      edges: [],
      priorities: new Map(),
    });
    expect(only?.unblocks).toBe(3);
  });
});
