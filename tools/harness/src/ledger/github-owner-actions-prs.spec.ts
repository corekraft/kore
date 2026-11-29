import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import { json, pagesUpTo } from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import {
  OWNER,
  REPO,
  pr,
  prPages,
  stubGhHelpers,
} from "./github-owner-actions-support.js";

vi.mock("./github-gh.js");

beforeEach(() => {
  stubGhHelpers();
  vi.mocked(pagesUpTo).mockResolvedValue({ entries: [] });
});

const SINCE = "2026-11-21T07:40:08Z";

/** Pull requests numbered from `first`, each with one review by the owner. */
const reviewed = (first: number, length: number) =>
  Array.from({ length }, (_, i) => pr(first + i, [OWNER]));

/** The `-f` fields of each search call, by name. */
const fields = () =>
  vi
    .mocked(json)
    .mock.calls.map(([, , args]) =>
      Object.fromEntries(
        args
          .filter((_, i) => args[i - 1] === "-f")
          .map((field) => [
            field.slice(0, field.indexOf("=")),
            field.slice(field.indexOf("=") + 1),
          ]),
      ),
    );

describe("fromActions: the pull request search, page after page", () => {
  it("reads 350 pull requests over four pages and records every owner review", async () => {
    prPages(
      { nodes: reviewed(1, 100), issueCount: 350, next: "c1" },
      { nodes: reviewed(101, 100), issueCount: 350, next: "c2" },
      { nodes: reviewed(201, 100), issueCount: 350, next: "c3" },
      { nodes: reviewed(301, 50), issueCount: 350 },
    );
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    if (typeof got === "string") {
      throw new Error(got);
    }
    expect(got.events.map((e) => e.number)).toEqual(
      Array.from({ length: 350 }, (_, i) => i + 1),
    );
    expect(got.warnings).toEqual([]);
    expect(fields().map((f) => f["after"])).toEqual([
      undefined,
      "c1",
      "c2",
      "c3",
    ]);
  });

  it("makes one search call for a window of 100 pull requests or fewer", async () => {
    prPages({ nodes: reviewed(1, 100) });
    await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    expect(vi.mocked(json)).toHaveBeenCalledTimes(1);
  });

  it("makes two search calls for 200, the two requests gh pr list --limit 200 sent", async () => {
    prPages(
      { nodes: reviewed(1, 100), issueCount: 200, next: "c1" },
      { nodes: reviewed(101, 100), issueCount: 200 },
    );
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    expect(vi.mocked(json)).toHaveBeenCalledTimes(2);
    expect(typeof got !== "string" && got.events).toHaveLength(200);
  });

  it("searches with the full window-start timestamp, not its day, newest updated first", async () => {
    prPages({ nodes: [] });
    await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    expect(fields()[0]?.["q"]).toBe(
      "repo:corekraft/kore is:pr updated:>=2026-11-21T07:40:08Z sort:updated-desc",
    );
    expect(vi.mocked(json).mock.calls[0]?.[2].slice(0, 2)).toEqual([
      "api",
      "graphql",
    ]);
  });

  it("asks each page for its pull requests' reviews, so no call is made per pull request", async () => {
    prPages({ nodes: [] });
    await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    const query = fields()[0]?.["query"] ?? "";
    expect(query).toContain("first: 100");
    expect(query).toMatch(
      /reviews\(last: 100\) \{ totalCount nodes \{ id author \{ login \} submittedAt \} \}/,
    );
  });

  it("records a pull request listed twice, as a page shifts under a new update, once", async () => {
    prPages(
      { nodes: reviewed(1, 100), issueCount: 101, next: "c1" },
      { nodes: [pr(100, [OWNER]), pr(101, [OWNER])], issueCount: 101 },
    );
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    if (typeof got === "string") {
      throw new Error(got);
    }
    expect(got.events).toHaveLength(101);
    expect(got.warnings).toEqual([]);
  });
});

describe("fromActions: reviews past one page of a pull request", () => {
  it("records the reviews it read and warns naming the pull request and the reviews left out", async () => {
    prPages({ nodes: [pr(12, [OWNER, OWNER], 130)] });
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    if (typeof got === "string") {
      throw new Error(got);
    }
    expect(got.events).toHaveLength(2);
    expect(got.warnings).toEqual([
      "Pull request #12 has 130 reviews and the search reads its newest 100 (REVIEWS_PAGE in github-owner-actions.ts), so its 128 older ones stay unrecorded. To record them, read that pull request's reviews in pages.",
    ]);
  });
});

describe("fromActions: a search answer it cannot read", () => {
  it.each([
    ["no data", {}],
    ["nodes not a list", { data: { search: { nodes: "x", issueCount: 0 } } }],
    ["no count", { data: { search: { nodes: [], pageInfo: {} } } }],
    [
      "a next page with no cursor",
      {
        data: {
          search: { nodes: [], issueCount: 1, pageInfo: { hasNextPage: true } },
        },
      },
    ],
  ])("refuses an answer with %s", async (_n, answer) => {
    vi.mocked(json).mockReset().mockResolvedValueOnce(answer);
    expect(await fromActions(fakeRunner(), REPO, OWNER, SINCE)).toBe(
      "gh pull request search did not print the search the poll reads; the gh version may have changed its output.",
    );
  });

  it("returns the message of a later page that fails, recording nothing", async () => {
    prPages(
      { nodes: reviewed(1, 100), issueCount: 150, next: "c1" },
      "gh pull request search failed",
    );
    expect(await fromActions(fakeRunner(), REPO, OWNER, SINCE)).toBe(
      "gh pull request search failed",
    );
  });
});
