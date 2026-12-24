import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import {
  authorOf,
  authorShapeError,
  trustedComments,
} from "../marker-author/index.js";
import { contextWith } from "./command-support.js";
import {
  issueCommentsRead,
  trustedIssueComments,
} from "./marker-author-reads.js";

vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("../marker-author/index.js", () => ({
  authorOf: vi.fn(),
  authorShapeError: vi.fn(),
  trustedComments: vi.fn(),
}));

const REPO = "corekraft/kore";
const RUNNER = { run: vi.fn() };
const context = () => contextWith({ runner: RUNNER });
const ROW = {
  id: 1,
  body: "one",
  created_at: "2026-12-01T00:00:00Z",
  html_url: "https://github.com/corekraft/kore/issues/9#issuecomment-1",
  user: { login: "junners", type: "User" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authorOf).mockImplementation((user) =>
    user === null || user === undefined ? null : (user as never),
  );
  vi.mocked(authorShapeError).mockReturnValue(undefined);
  vi.mocked(trustedComments).mockImplementation((comments) => comments);
});

describe("issueCommentsRead", () => {
  it("reads the comments through REST, paginated and slurped, and flattens the pages", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [ROW],
      [{ ...ROW, id: 2, body: "two" }],
    ]);

    const read = await issueCommentsRead(context(), REPO, 9);

    expect(ghJson).toHaveBeenCalledWith(RUNNER, "api issues comments", [
      "api",
      "repos/corekraft/kore/issues/9/comments",
      "--paginate",
      "--slurp",
    ]);
    expect(authorShapeError).toHaveBeenCalledWith([
      ROW,
      { ...ROW, id: 2, body: "two" },
    ]);
    expect(read).toMatchObject({
      value: [
        {
          id: 1,
          body: "one",
          createdAt: "2026-12-01T00:00:00Z",
          login: "junners",
        },
        { id: 2, body: "two" },
      ],
    });
  });

  it("gives each comment the author the author reader gives, and its login", async () => {
    vi.mocked(ghJson).mockResolvedValue([[ROW]]);
    vi.mocked(authorOf).mockReturnValue({
      login: "kore-writer[bot]",
      type: "Bot",
    });

    await expect(issueCommentsRead(context(), REPO, 9)).resolves.toMatchObject({
      value: [{ login: "kore-writer[bot]", author: { type: "Bot" } }],
    });
    expect(authorOf).toHaveBeenCalledWith(ROW.user);
  });

  it("refuses, naming the issue, when the rows carry no author or type field", async () => {
    vi.mocked(ghJson).mockResolvedValue([[ROW]]);
    vi.mocked(authorShapeError).mockReturnValue(
      "the comments carry no author field",
    );

    const read = await issueCommentsRead(context(), REPO, 9);

    expect(read).toMatchObject({
      error: expect.stringContaining("no author field"),
    });
    expect(read).toMatchObject({ error: expect.stringContaining("#9") });
  });

  it("refuses when gh prints no list of pages, rather than reading no comments", async () => {
    vi.mocked(ghJson).mockResolvedValue({ message: "not a list" });

    await expect(issueCommentsRead(context(), REPO, 9)).resolves.toMatchObject({
      error: expect.stringContaining("no list of pages"),
    });
    expect(authorShapeError).not.toHaveBeenCalled();
  });

  it("passes on a gh failure unchanged", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh api failed");

    await expect(issueCommentsRead(context(), REPO, 9)).resolves.toEqual({
      error: "gh api failed",
    });
  });
});

describe("trustedIssueComments", () => {
  it("gives the trusted comments the trust the caller passes", async () => {
    vi.mocked(ghJson).mockResolvedValue([[ROW]]);
    vi.mocked(trustedComments).mockReturnValue([]);

    await expect(
      trustedIssueComments(context(), REPO, 9, { owner: "junners" }),
    ).resolves.toEqual({ value: [] });
    expect(trustedComments).toHaveBeenCalledWith(expect.any(Array), {
      owner: "junners",
    });
  });

  it("passes on the read's refusal and keeps nothing", async () => {
    vi.mocked(ghJson).mockResolvedValue([[ROW]]);
    vi.mocked(authorShapeError).mockReturnValue(
      "the comments carry no type field",
    );

    await expect(
      trustedIssueComments(context(), REPO, 9, { owner: "junners" }),
    ).resolves.toMatchObject({
      error: expect.stringContaining("no type field"),
    });
    expect(trustedComments).not.toHaveBeenCalled();
  });
});

describe("the fix for a comment with no author", () => {
  it("tells the author check to run the comments read by hand, not a gh login check", async () => {
    vi.mocked(ghJson).mockResolvedValue([[ROW]]);
    vi.mocked(authorShapeError).mockReturnValue(
      "the comments carry no author field",
    );

    const read = await issueCommentsRead(context(), REPO, 9);

    expect(read).toMatchObject({
      error: expect.stringContaining(
        `Run \`gh api repos/${REPO}/issues/9/comments\``,
      ),
    });
    expect(read).not.toMatchObject({
      error: expect.stringContaining("Check gh auth status"),
    });
  });
});
