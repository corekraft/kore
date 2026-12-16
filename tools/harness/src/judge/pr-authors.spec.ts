import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { parsePrComments } from "./pr-comments.js";
import { run } from "./pr-read.js";
import { authoredOf, commentRecordsOf, reviewRecordsOf } from "./pr-authors.js";

vi.mock("./pr-read.js", () => ({ run: vi.fn() }));
vi.mock("./pr-comments.js", () => ({ parsePrComments: vi.fn() }));

const FIX = "Check `gh auth status`, then rerun `harness judge merge 42`.";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";

const REVIEW = {
  id: 9001,
  state: "APPROVED",
  body: "SIGNED judge approve",
  commit_id: HEAD,
  submitted_at: "2026-01-02T03:00:00Z",
  user: { login: "kore-judge[bot]", id: 271, type: "Bot" },
};

describe("reviewRecordsOf reads a REST review into the trail's record", () => {
  it("reads the state, body, commit, submit time and the author's login and type", () => {
    expect(reviewRecordsOf(JSON.stringify([[REVIEW]]))).toEqual([
      {
        state: "APPROVED",
        body: "SIGNED judge approve",
        submittedAt: "2026-01-02T03:00:00Z",
        commit: { oid: HEAD },
        author: { login: "kore-judge[bot]", type: "Bot" },
      },
    ]);
  });

  it("reads every page of a --slurp listing, in order", () => {
    const second = { ...REVIEW, id: 9002, body: "second" };
    const records = reviewRecordsOf(JSON.stringify([[REVIEW], [second]]));
    expect(records?.map((record) => record["body"])).toEqual([
      "SIGNED judge approve",
      "second",
    ]);
  });

  it("reads an empty listing as no reviews", () => {
    expect(reviewRecordsOf(JSON.stringify([[]]))).toEqual([]);
  });

  it("leaves the author null when the review carries no user", () => {
    const { user: _user, ...anonymous } = REVIEW;
    expect(
      reviewRecordsOf(JSON.stringify([[anonymous]]))?.[0]?.["author"],
    ).toBe(null);
  });

  it("leaves the login and type empty when the user carries neither", () => {
    const blank = { ...REVIEW, user: {} };
    expect(reviewRecordsOf(JSON.stringify([[blank]]))?.[0]?.["author"]).toEqual(
      { login: "", type: "" },
    );
  });

  it.each([
    ["the output is not JSON", "not json"],
    ["a page is not a list", JSON.stringify([REVIEW])],
    ["a review is not an object", JSON.stringify([["text"]])],
  ])("reads no reviews when %s", (_name, stdout) => {
    expect(reviewRecordsOf(stdout)).toBeUndefined();
  });
});

describe("commentRecordsOf keeps a comment's author as login and type", () => {
  beforeEach(() => {
    vi.mocked(parsePrComments).mockReset();
  });

  it("maps each parsed comment to the trail's record shape", () => {
    vi.mocked(parsePrComments).mockReturnValue([
      {
        body: "Sent back by the judge: x",
        author: "junners",
        type: "User",
        createdAt: "2026-01-02T04:00:00Z",
      },
    ]);
    expect(commentRecordsOf("[[]]")).toEqual([
      {
        body: "Sent back by the judge: x",
        createdAt: "2026-01-02T04:00:00Z",
        author: { login: "junners", type: "User" },
      },
    ]);
  });

  it("leaves the type empty when the parsed comment carries none", () => {
    vi.mocked(parsePrComments).mockReturnValue([
      { body: "x", author: "kore-judge", createdAt: "2026-01-02T04:00:00Z" },
    ]);
    expect(commentRecordsOf("[[]]")?.[0]?.["author"]).toEqual({
      login: "kore-judge",
      type: "",
    });
  });

  it("reads no comments when the output is unreadable", () => {
    vi.mocked(parsePrComments).mockReturnValue(undefined);
    expect(commentRecordsOf("not json")).toBeUndefined();
  });
});

describe("authoredOf reads the reviews and comments of a pull request", () => {
  const context = {} as CommandContext;

  beforeEach(() => {
    vi.mocked(run).mockReset();
    vi.mocked(parsePrComments).mockReset();
  });

  it("asks gh for the reviews and the comments through REST, with every page", async () => {
    vi.mocked(run).mockResolvedValue("[[]]");
    vi.mocked(parsePrComments).mockReturnValue([]);
    await authoredOf(context, "/repo", "corekraft/kore", 42, FIX);
    expect(run).toHaveBeenCalledWith(
      context,
      "/repo",
      ["api", "repos/corekraft/kore/pulls/42/reviews", "--paginate", "--slurp"],
      42,
      FIX,
    );
    expect(run).toHaveBeenCalledWith(
      context,
      "/repo",
      [
        "api",
        "repos/corekraft/kore/issues/42/comments",
        "--paginate",
        "--slurp",
      ],
      42,
      FIX,
    );
  });

  it("returns the reviews and the comments in the trail's record shape", async () => {
    vi.mocked(run).mockResolvedValueOnce(JSON.stringify([[REVIEW]]));
    vi.mocked(run).mockResolvedValueOnce("[[]]");
    vi.mocked(parsePrComments).mockReturnValue([
      { body: "b", author: "junners", type: "User", createdAt: "t" },
    ]);
    const authored = await authoredOf(
      context,
      "/repo",
      "corekraft/kore",
      42,
      FIX,
    );
    expect(authored.reviews).toHaveLength(1);
    expect(authored.comments).toEqual([
      { body: "b", createdAt: "t", author: { login: "junners", type: "User" } },
    ]);
  });

  it("refuses unreadable reviews, and names the pull request and the fix", async () => {
    vi.mocked(run).mockResolvedValue("not json");
    vi.mocked(parsePrComments).mockReturnValue([]);
    await expect(
      authoredOf(context, "/repo", "corekraft/kore", 42, FIX),
    ).rejects.toThrow(
      new JudgeError(
        `gh returned unreadable reviews or comments for PR #42. ${FIX}`,
      ),
    );
  });

  it("refuses unreadable comments", async () => {
    vi.mocked(run).mockResolvedValue("[[]]");
    vi.mocked(parsePrComments).mockReturnValue(undefined);
    await expect(
      authoredOf(context, "/repo", "corekraft/kore", 42, FIX),
    ).rejects.toThrow(/unreadable reviews or comments for PR #42/);
  });
});
