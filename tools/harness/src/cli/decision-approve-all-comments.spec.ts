vi.mock("./authored-comments.js", () => ({
  authoredCommentsOf: vi.fn(() => Promise.resolve({ value: undefined })),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { readComments } from "./decision-approve-all-reads.js";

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

vi.mock("../decision/index.js", () => ({
  BRIEF_LABEL: "shape:decision",
  editPageOf: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
vi.mock("../plan/index.js", () => {
  class ReadFailure extends Error {}
  return { GraphReadError: ReadFailure, readGraphIssues: vi.fn() };
});

const REPO = "corekraft/kore";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readComments reads one decision's comments through gh", () => {
  it("maps each comment's body, time and author login from the decision's own issue view", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      comments: [
        {
          body: "hold",
          createdAt: "2026-11-29T05:00:00Z",
          author: { login: "corekraft-owner" },
        },
      ],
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
      value: [
        {
          body: "hold",
          at: "2026-11-29T05:00:00Z",
          login: "corekraft-owner",
        },
      ],
    });
  });

  it("reads a comment with no author as an empty login", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      comments: [{ body: "approve", createdAt: "2026-11-29T05:00:00Z" }],
    });
    const { ctx } = harness();

    expect(await readComments(ctx, REPO, 2254)).toEqual({
      value: [{ body: "approve", at: "2026-11-29T05:00:00Z", login: "" }],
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
