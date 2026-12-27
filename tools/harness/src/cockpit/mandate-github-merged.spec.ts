import { describe, expect, it } from "vitest";
import { mergedReadOf, nextPageOnce } from "./mandate-github-merged.js";
import type { PullPage } from "./mandate-pulls.js";

const FIRST: PullPage = {
  hasNextPage: true,
  endCursor: "cursor-next",
  pulls: [],
};
const SECOND: PullPage = { hasNextPage: false, endCursor: null, pulls: [] };

describe("two reads of the next merged page at the same time", () => {
  it("reads the next page once and gives both callers that page", async () => {
    const merged = mergedReadOf(FIRST, "is:merged");
    let reads = 0;
    const readPage = async () => {
      reads += 1;
      return SECOND;
    };
    const learn = async () => true;

    const answers = await Promise.all([
      nextPageOnce(merged, "cursor-next", readPage, learn),
      nextPageOnce(merged, "cursor-next", readPage, learn),
    ]);

    expect(answers).toEqual([true, true]);
    expect(reads).toBe(1);
    expect(merged.pages).toEqual([FIRST, SECOND]);
  });

  it("does not read the page again after a read of it failed", async () => {
    const merged = mergedReadOf(FIRST, "is:merged");
    let reads = 0;
    const readPage = async () => {
      reads += 1;
      return null;
    };
    const learn = async () => true;

    const answers = await Promise.all([
      nextPageOnce(merged, "cursor-next", readPage, learn),
      nextPageOnce(merged, "cursor-next", readPage, learn),
    ]);

    expect(answers).toEqual([false, false]);
    expect(reads).toBe(1);
    expect(merged.pages).toEqual([FIRST]);
  });
});
