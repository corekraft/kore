import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { authoredCommentsOf } from "./authored-comments.js";
import { readComments } from "./decision-approve-all-reads.js";

vi.mock("../decision/index.js", () => ({ editPageOf: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
vi.mock("../plan/index.js", () => ({}));
vi.mock("./authored-comments.js", () => ({ authoredCommentsOf: vi.fn() }));

const REPO = "corekraft/kore";
const context = () => contextWith({ runner: { run: vi.fn() } });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readComments with marker-known-authors on", () => {
  it("gives each decision's trusted comments, with their logins and times", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      value: [
        {
          id: 4,
          body: "approve",
          createdAt: "2026-12-01T00:00:00Z",
          url: "u",
          login: "junners",
          author: { login: "junners", type: "User" },
        },
      ],
    });

    await expect(readComments(context(), REPO, 7)).resolves.toEqual({
      value: [
        { body: "approve", at: "2026-12-01T00:00:00Z", login: "junners" },
      ],
    });
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("refuses with the authors' read's message, and reads nothing else", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      error: "the comments carry no type field",
    });

    await expect(readComments(context(), REPO, 7)).resolves.toEqual({
      error: "the comments carry no type field",
    });
    expect(ghJson).not.toHaveBeenCalled();
  });
});

describe("readComments with marker-known-authors off", () => {
  it("reads the comments through gh issue view, as before", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({ value: undefined });
    vi.mocked(ghJson).mockResolvedValue({
      comments: [
        { body: "approve", createdAt: "t", author: { login: "junners" } },
      ],
    });

    await expect(readComments(context(), REPO, 7)).resolves.toEqual({
      value: [{ body: "approve", at: "t", login: "junners" }],
    });
  });
});
