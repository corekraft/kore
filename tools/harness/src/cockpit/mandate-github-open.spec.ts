import { describe, expect, it, vi } from "vitest";
import { openPagesOf } from "./mandate-github-open.js";
import type { PullPage } from "./mandate-pulls.js";

const page = (
  hasNextPage: boolean,
  endCursor: string | null = "next",
): PullPage => ({ hasNextPage, endCursor, pulls: [] });

describe("the pages of the open pull requests", () => {
  it("are read oldest first, each from the end of the page before it", async () => {
    const first = page(true, "cursor-1");
    const last = page(false);
    const readPage = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(last);

    expect(await openPagesOf(readPage)).toEqual([first, last]);
    expect(readPage.mock.calls).toEqual([
      ["is:open sort:created-asc", null],
      ["is:open sort:created-asc", "cursor-1"],
    ]);
  });

  it("are all given when the fifth page is the last one", async () => {
    const readPage = vi.fn().mockResolvedValue(page(true));
    for (let read = 0; read < 4; read += 1) {
      readPage.mockResolvedValueOnce(page(true));
    }
    readPage.mockResolvedValueOnce(page(false));

    expect(await openPagesOf(readPage)).toHaveLength(5);
  });

  it.each([
    ["past-limit", "there is a sixth page", page(true), 5],
    ["no-cursor", "a next page has no end cursor", page(true, null), 1],
    ["unread", "a page cannot be read", null, 1],
  ])("stop as %s when %s", async (stop, _case, answer, reads) => {
    const readPage = vi.fn().mockResolvedValue(answer);

    expect(await openPagesOf(readPage)).toBe(stop);
    expect(readPage).toHaveBeenCalledTimes(reads);
  });
});
