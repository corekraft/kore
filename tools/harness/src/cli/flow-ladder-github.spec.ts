import { describe, expect, it } from "vitest";
import { ITEMS, runnerWith } from "./flow-ladder-facts-support.js";
import { readItems } from "./flow-ladder-github.js";

const REPO = "corekraft/kore";
const OPEN_ISSUE = {
  __typename: "Issue",
  state: "OPEN",
  closedAt: null,
  labels: { totalCount: 0, nodes: [] },
};

describe("readItems: one batched GraphQL read per fifty listed items", () => {
  it("reads fifty items in one query, and fifty-one items in two", async () => {
    const numbers = Array.from({ length: 51 }, (_, index) => index + 1);
    const items = Object.fromEntries(
      numbers.map((number) => [number, OPEN_ISSUE]),
    );
    const calls: string[] = [];

    const read = await readItems(runnerWith({}, items, calls), REPO, numbers);

    expect(read.size).toBe(51);
    expect(calls).toEqual(["graphql", "graphql"]);
  });

  it("reads no item, and makes no call, for an empty list", async () => {
    const calls: string[] = [];

    await expect(
      readItems(runnerWith({}, ITEMS, calls), REPO, []),
    ).resolves.toEqual(new Map());
    expect(calls).toEqual([]);
  });
});

describe("readItems: an answer that leaves an item out", () => {
  it("refuses, naming the item, when GraphQL returns no issue or pull request for it", async () => {
    const runner = runnerWith({}, { 2278: ITEMS[2278] });

    await expect(readItems(runner, REPO, [2278, 2343])).rejects.toThrow(
      "Issue #2343 was not found in corekraft/kore. Check the number and the repository, then rerun.",
    );
  });

  it("refuses, naming the item, when its labels run past the first hundred", async () => {
    const labels = {
      totalCount: 101,
      nodes: Array.from({ length: 100 }, (_, index) => ({
        name: `label-${index}`,
      })),
    };
    const runner = runnerWith({}, { 2278: { ...ITEMS[2278], labels } });

    await expect(readItems(runner, REPO, [2278])).rejects.toThrow(
      "#2278 has more than 100 labels, or its labels cannot be read, so its shape label cannot be read; rerun the command.",
    );
  });
});
