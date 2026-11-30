import { beforeEach, describe, expect, it, vi } from "vitest";
import { editPageOf } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { GraphReadError, readGraphIssues } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import {
  readComments,
  readEdits,
  readOpenGraph,
  readOwnerItems,
  readRepo,
} from "./decision-approve-all-reads.js";

/** A command context over a fake runner, which is the only thing these reads use. */
function harness() {
  const runner = { run: vi.fn() };
  const ctx = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      env: {},
      stdout: () => undefined,
      stderr: () => undefined,
    },
    {},
    false,
  );
  return { ctx, runner };
}

// Each read is the unit: gh (through ghJson), the graph reader and the edit page's parser are mocked, so each test
// asserts the gh call a read makes, what it returns, and the message it gives when the read fails.

vi.mock("../decision/index.js", () => ({
  BRIEF_LABEL: "shape:decision",
  editPageOf: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
// The graph reader's error class is real and the reader is mocked: the reads catch the class the reader throws.
vi.mock("../plan/index.js", () => {
  class ReadFailure extends Error {}
  return { GraphReadError: ReadFailure, readGraphIssues: vi.fn() };
});

const REPO = "corekraft/kore";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readRepo reads the repository's owner and name through gh", () => {
  it("returns the nameWithOwner gh prints for the checkout", async () => {
    vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
    const { ctx, runner } = harness();

    const result = await readRepo(ctx);

    expect(ghJson).toHaveBeenCalledWith(runner, "repo view", [
      "repo",
      "view",
      "--json",
      "nameWithOwner",
    ]);
    expect(result).toEqual({ value: REPO });
  });

  it("returns gh's message when the repository read fails", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh repo view failed: no auth");
    const { ctx } = harness();

    expect(await readRepo(ctx)).toEqual({
      error: "gh repo view failed: no auth",
    });
  });

  it("refuses a repo view with no nameWithOwner, naming the next step", async () => {
    vi.mocked(ghJson).mockResolvedValue({});
    const { ctx } = harness();

    const result = await readRepo(ctx);

    expect(result).toMatchObject({
      error: expect.stringMatching(/gh auth status/),
    });
  });
});

describe("readOwnerItems reads the owner-items issue's body and comments through gh", () => {
  it("reads #1923 with its body and comments, and maps each comment's body and time", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      body: "the inbox",
      comments: [{ body: "approve all", createdAt: "2026-11-29T04:00:00Z" }],
    });
    const { ctx, runner } = harness();

    const result = await readOwnerItems(ctx, REPO);

    expect(ghJson).toHaveBeenCalledWith(runner, "issue view", [
      "issue",
      "view",
      "1923",
      "--repo",
      REPO,
      "--json",
      "body,comments",
    ]);
    expect(result).toEqual({
      value: {
        body: "the inbox",
        comments: [{ body: "approve all", at: "2026-11-29T04:00:00Z" }],
      },
    });
  });

  it("returns gh's message when the issue read fails", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed for #1923");
    const { ctx } = harness();

    expect(await readOwnerItems(ctx, REPO)).toEqual({
      error: "gh issue view failed for #1923",
    });
  });

  it("refuses an answer with no body, naming the issue and the next step", async () => {
    vi.mocked(ghJson).mockResolvedValue({ comments: [] });
    const { ctx } = harness();

    const result = await readOwnerItems(ctx, REPO);

    expect(result).toMatchObject({
      error: expect.stringMatching(/no body for #1923.*gh auth status/),
    });
  });
});

describe("readEdits reads every page of the owner-items body's edit history through gh api graphql", () => {
  it("reads each page with the owner and name, then the next page after its cursor, and joins the edits", async () => {
    vi.mocked(ghJson)
      .mockResolvedValueOnce({ page: 1 })
      .mockResolvedValueOnce({ page: 2 });
    vi.mocked(editPageOf)
      .mockReturnValueOnce({
        edits: [{ editedAt: "2026-11-29T05:00:00Z", diff: "newer" }],
        next: "cursor-1",
      })
      .mockReturnValueOnce({
        edits: [{ editedAt: "2026-11-29T03:00:00Z", diff: "older" }],
        next: undefined,
      });
    const { ctx, runner } = harness();

    const result = await readEdits(ctx, REPO);

    const calls = vi.mocked(ghJson).mock.calls;
    expect(calls[0]?.[0]).toBe(runner);
    expect(calls[0]?.[2]).toEqual([
      "api",
      "graphql",
      "-f",
      expect.stringMatching(/^query=query\(/),
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
    ]);
    expect(calls[1]?.[2]).toContain("after=cursor-1");
    expect(result).toEqual({
      value: [
        { editedAt: "2026-11-29T05:00:00Z", diff: "newer" },
        { editedAt: "2026-11-29T03:00:00Z", diff: "older" },
      ],
    });
  });

  it("refuses a repository that is not owner/name, naming the remote to check", async () => {
    const { ctx } = harness();

    const result = await readEdits(ctx, "kore");

    expect(result).toMatchObject({
      error: expect.stringMatching(/not owner\/name.*remote/),
    });
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("returns gh's message when a page read fails", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh api graphql failed");
    const { ctx } = harness();

    expect(await readEdits(ctx, REPO)).toEqual({
      error: "gh api graphql failed",
    });
  });

  it("returns the page's own message when a page cannot be read", async () => {
    vi.mocked(ghJson).mockResolvedValue({ data: null });
    vi.mocked(editPageOf).mockReturnValue("the page message");
    const { ctx } = harness();

    expect(await readEdits(ctx, REPO)).toEqual({ error: "the page message" });
  });

  it("stops with a message when GitHub returns the same cursor twice, rather than reading forever", async () => {
    vi.mocked(ghJson).mockResolvedValue({});
    vi.mocked(editPageOf).mockReturnValue({ edits: [], next: "same" });
    const { ctx } = harness();

    const result = await readEdits(ctx, REPO);

    expect(result).toMatchObject({
      error: expect.stringMatching(/same edit history page twice/),
    });
  });
});

describe("readEdits asks GitHub for the fields the body-at-a-time rule reads", () => {
  it("asks for each edit's editedAt and diff, and no createdAt, since the rule places an edit by when it was edited", async () => {
    vi.mocked(ghJson).mockResolvedValueOnce({});
    vi.mocked(editPageOf).mockReturnValueOnce({ edits: [], next: undefined });
    const { ctx } = harness();

    await readEdits(ctx, REPO);

    const query = vi.mocked(ghJson).mock.calls[0]?.[2]?.[3];
    expect(query).toMatch(/nodes \{ editedAt diff \}/);
    expect(query).not.toMatch(/createdAt/);
  });
});

describe("readOpenGraph reads every open issue through graph's reader, in ascending order", () => {
  it("returns the open issues, lowest number first, and no closed one", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      {
        number: 2300,
        state: "open",
        labels: ["shape:decision"],
        body: "b",
        blockedBy: [],
      },
      {
        number: 2254,
        state: "open",
        labels: ["shape:decision"],
        body: "b",
        blockedBy: [],
      },
      {
        number: 2270,
        state: "closed",
        labels: ["shape:decision"],
        body: "b",
        blockedBy: [],
      },
      {
        number: 2280,
        state: "open",
        labels: ["plan-18"],
        body: "b",
        blockedBy: [],
      },
    ]);
    const { ctx, runner } = harness();

    const result = await readOpenGraph(ctx, REPO);

    expect(readGraphIssues).toHaveBeenCalledWith(runner, REPO, {
      kind: "open",
    });
    expect(result).toMatchObject({
      value: [{ number: 2254 }, { number: 2280 }, { number: 2300 }],
    });
  });

  it("returns the graph error's message when the graph cannot be read", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError("gh graph read failed: check gh auth status"),
    );
    const { ctx } = harness();

    expect(await readOpenGraph(ctx, REPO)).toEqual({
      error: "gh graph read failed: check gh auth status",
    });
  });

  it("rethrows an error that is not the graph's, rather than hiding it", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(new TypeError("a bug"));
    const { ctx } = harness();

    await expect(readOpenGraph(ctx, REPO)).rejects.toThrow(TypeError);
  });
});

describe("readComments reads one decision's comments through gh", () => {
  it("maps each comment's body and time from the decision's own issue view", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      comments: [{ body: "hold", createdAt: "2026-11-29T05:00:00Z" }],
    });
    const { ctx, runner } = harness();

    const result = await readComments(ctx, REPO, 2254);

    expect(ghJson).toHaveBeenCalledWith(runner, "issue view", [
      "issue",
      "view",
      "2254",
      "--repo",
      REPO,
      "--json",
      "comments",
    ]);
    expect(result).toEqual({
      value: [{ body: "hold", at: "2026-11-29T05:00:00Z" }],
    });
  });

  it("returns gh's message when the decision's read fails", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed for #2254");
    const { ctx } = harness();

    expect(await readComments(ctx, REPO, 2254)).toEqual({
      error: "gh issue view failed for #2254",
    });
  });
});
