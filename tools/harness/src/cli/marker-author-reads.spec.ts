import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import {
  issueCommentsRead,
  trustedIssueComments,
} from "./marker-author-reads.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));

const REPO = "corekraft/kore";
const RUNNER = { run: vi.fn() };
const context = () => contextWith({ runner: RUNNER });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("issueCommentsRead", () => {
  it("reads the issue's comments through REST, paginated and slurped, and flattens the pages", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [
        {
          id: 1,
          body: "one",
          created_at: "2026-12-01T00:00:00Z",
          html_url: "https://github.com/corekraft/kore/issues/9#issuecomment-1",
          user: { login: "junners", type: "User" },
        },
      ],
      [
        {
          id: 2,
          body: "two",
          created_at: "2026-12-02T00:00:00Z",
          html_url: "https://github.com/corekraft/kore/issues/9#issuecomment-2",
          user: { login: "kore-writer[bot]", type: "Bot" },
        },
      ],
    ]);
    const read = await issueCommentsRead(context(), REPO, 9);
    expect(ghJson).toHaveBeenCalledWith(RUNNER, "api issues comments", [
      "api",
      "repos/corekraft/kore/issues/9/comments",
      "--paginate",
      "--slurp",
    ]);
    expect(read).toEqual({
      value: [
        {
          id: 1,
          body: "one",
          createdAt: "2026-12-01T00:00:00Z",
          url: "https://github.com/corekraft/kore/issues/9#issuecomment-1",
          login: "junners",
          author: { login: "junners", type: "User" },
        },
        {
          id: 2,
          body: "two",
          createdAt: "2026-12-02T00:00:00Z",
          url: "https://github.com/corekraft/kore/issues/9#issuecomment-2",
          login: "kore-writer[bot]",
          author: { login: "kore-writer[bot]", type: "Bot" },
        },
      ],
    });
  });
});

describe("issueCommentsRead authors", () => {
  it("reads a null user as no author, so the comment is ignored later", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [
        { body: "gone", created_at: "t", html_url: "u", user: null },
        {
          body: "ok",
          created_at: "t",
          html_url: "u",
          user: { login: "junners", type: "User" },
        },
      ],
    ]);
    const read = await issueCommentsRead(context(), REPO, 9);
    expect(read).toMatchObject({
      value: [
        { body: "gone", author: null },
        { body: "ok", author: { type: "User" } },
      ],
    });
  });
});

describe("issueCommentsRead refusals", () => {
  it("passes on a gh failure unchanged", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh api failed");
    await expect(issueCommentsRead(context(), REPO, 9)).resolves.toEqual({
      error: "gh api failed",
    });
  });

  it("refuses when the fetch carries no author field at all, naming the issue", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [{ body: "a", created_at: "t", html_url: "u" }],
    ]);
    const read = await issueCommentsRead(context(), REPO, 9);
    expect(read).toMatchObject({
      error: expect.stringContaining("no author field"),
    });
    expect(read).toMatchObject({ error: expect.stringContaining("#9") });
  });

  it("refuses when the fetch carries no type field at all", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [
        {
          body: "a",
          created_at: "t",
          html_url: "u",
          user: { login: "junners" },
        },
      ],
    ]);
    const read = await issueCommentsRead(context(), REPO, 9);
    expect(read).toMatchObject({
      error: expect.stringContaining("no type field"),
    });
  });
});

describe("trustedIssueComments", () => {
  it("keeps only the comments from trusted authors, after the read", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [
        {
          body: "owner",
          created_at: "t",
          html_url: "u",
          user: { login: "junners", type: "User" },
        },
        {
          body: "bot",
          created_at: "t",
          html_url: "u",
          user: { login: "github-actions[bot]", type: "Bot" },
        },
      ],
    ]);
    const read = await trustedIssueComments(context(), REPO, 9, {
      owner: "junners",
    });
    expect(read).toMatchObject({
      value: [{ body: "owner" }],
    });
  });

  it("passes on the read's refusal and keeps nothing", async () => {
    vi.mocked(ghJson).mockResolvedValue([
      [{ body: "a", created_at: "t", html_url: "u" }],
    ]);
    await expect(
      trustedIssueComments(context(), REPO, 9, { owner: "junners" }),
    ).resolves.toMatchObject({
      error: expect.stringContaining("no author field"),
    });
  });
});
