import { describe, expect, expectTypeOf, it } from "vitest";
import type { IssueInput } from "../plan/index.js";
import { unblockInputOf } from "./unblock-edges.js";
import type { UnblockEdge, UnblockInput } from "./unblock.js";

const issue = (
  overrides: Partial<IssueInput> & { number: number },
): IssueInput => ({
  state: "open",
  labels: [],
  body: "",
  blockedBy: [],
  ...overrides,
});

// The graph reader's output for a small slice of the tracker. #1 is open and
// blocks #2, #3 and #6. #3 carries edge:hot-file, so its link is only a shared
// file. #4 is closed and blocks #5. #6 repeats its link to #1 once.
const FIXTURE: IssueInput[] = [
  issue({ number: 1 }),
  issue({ number: 2, blockedBy: [1] }),
  issue({ number: 3, labels: ["edge:hot-file"], blockedBy: [1] }),
  issue({ number: 4, state: "closed" }),
  issue({ number: 5, blockedBy: [4] }),
  issue({ number: 6, blockedBy: [1, 1] }),
];

describe("the unblock input adapter's signature", () => {
  it("takes the reader's issues and returns the edge list and the open set the counter reads", () => {
    expectTypeOf(unblockInputOf).parameters.toEqualTypeOf<
      [readonly IssueInput[]]
    >();
    expectTypeOf(unblockInputOf).returns.toEqualTypeOf<UnblockInput>();
  });
});

describe("the unblock input adapter's edge list", () => {
  it("turns each blocked-by link into one edge from the blocker to the item that waits on it, in reader order", () => {
    const input = unblockInputOf(FIXTURE);

    expect(input.edges).toEqual<UnblockEdge[]>([
      { blocker: 1, blocked: 2, hotFile: false },
      { blocker: 1, blocked: 3, hotFile: true },
      { blocker: 4, blocked: 5, hotFile: false },
      { blocker: 1, blocked: 6, hotFile: false },
    ]);
  });

  it("flags an edge hot-file exactly when the waiting item carries edge:hot-file", () => {
    const hot = unblockInputOf(FIXTURE).edges.filter((edge) => edge.hotFile);

    expect(hot).toEqual([{ blocker: 1, blocked: 3, hotFile: true }]);
  });

  it("keeps a link from a closed blocker, so the counter reads it as closed", () => {
    const edges = unblockInputOf(FIXTURE).edges;

    expect(edges).toContainEqual({ blocker: 4, blocked: 5, hotFile: false });
  });

  it("counts a link repeated in one item's blocked-by list once", () => {
    const input = unblockInputOf([issue({ number: 2, blockedBy: [1, 1] })]);

    expect(input.edges).toEqual<UnblockEdge[]>([
      { blocker: 1, blocked: 2, hotFile: false },
    ]);
  });

  it("adds no edge for an item with no blocked-by link", () => {
    const input = unblockInputOf([issue({ number: 9 })]);

    expect(input.edges).toEqual([]);
  });

  it("keeps a link whose blocker is not in the list, since the counter reads an unlisted number as closed", () => {
    const input = unblockInputOf([issue({ number: 2, blockedBy: [99] })]);

    expect(input.edges).toEqual<UnblockEdge[]>([
      { blocker: 99, blocked: 2, hotFile: false },
    ]);
  });
});

describe("the unblock input adapter's open set", () => {
  it("lists every open item and no closed one", () => {
    const input = unblockInputOf(FIXTURE);

    expect(input.open).toEqual(new Set([1, 2, 3, 5, 6]));
  });

  it("lists no item when every issue is closed", () => {
    const input = unblockInputOf([
      issue({ number: 1, state: "closed" }),
      issue({ number: 2, state: "closed", blockedBy: [1] }),
    ]);

    expect(input.open).toEqual(new Set());
  });
});

describe("the unblock input adapter's purity", () => {
  it("leaves the reader's issues as they were", () => {
    const before = structuredClone(FIXTURE);

    unblockInputOf(FIXTURE);

    expect(FIXTURE).toEqual(before);
  });
});
