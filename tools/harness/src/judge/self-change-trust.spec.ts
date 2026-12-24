import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeWriters, type ChangeCommit } from "./change-authors.js";
import { JudgeError } from "./errors.js";
import { parsePrComments } from "./pr-comments.js";
import {
  authorMarker,
  challengeMarker,
  selfChangeCheck,
  type SelfChangeView,
} from "./self-change.js";

vi.mock("./change-authors.js");

const HEAD = "a".repeat(40);
const AUTHOR = { role: "writer", session: "w1", model: "claude-haiku-5-5" };
const CHALLENGER = {
  role: "challenger",
  session: "c1",
  model: "claude-sonnet-5-5",
};
const BODY = `sender: writer w1 (pr evidence)\n${authorMarker(AUTHOR)}\nSummary.`;
const COMMIT: ChangeCommit = {
  sha: "1".repeat(40),
  parents: 1,
  message: "Fix\n\nCo-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>",
};
const TRUST = { owner: "owner" };
const AGREE = `c1 agree\n${challengeMarker("agree", HEAD)}`;
const AT = "2026-12-04T10:00:00Z";

const rowOf = (body: string, user: unknown) => ({
  body,
  created_at: AT,
  ...(user === undefined ? {} : { user }),
});

function commentsOf(rows: unknown[]): SelfChangeView["comments"] {
  const parsed = parsePrComments(JSON.stringify([rows]));
  if (parsed === undefined) {
    throw new Error("the fixture rows do not parse");
  }
  return parsed;
}

function check(comments: SelfChangeView["comments"], trust?: typeof TRUST) {
  return selfChangeCheck(
    { body: BODY, comments, headSha: HEAD },
    ["owner"],
    () => CHALLENGER,
    [COMMIT],
    { trust },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(changeWriters).mockReturnValue({ models: [AUTHOR.model] });
});

describe("selfChangeCheck counts a challenger verdict only from a trusted account", () => {
  it("does not count a verdict from a bot that is named as the owner", () => {
    const comments = commentsOf([
      rowOf(AGREE, { login: "owner", type: "Bot" }),
    ]);
    expect(check(comments, TRUST)).toEqual({
      result: "missing",
      detail: expect.stringContaining("no challenger verdict"),
    });
  });

  it("counts the same verdict from the owner's user account", () => {
    const comments = commentsOf([
      rowOf(AGREE, { login: "owner", type: "User" }),
    ]);
    expect(check(comments, TRUST)).toEqual({ result: "pass" });
  });

  it("counts the bot verdict as before when marker-known-authors is off", () => {
    const comments = commentsOf([
      rowOf(AGREE, { login: "owner", type: "Bot" }),
    ]);
    expect(check(comments, undefined)).toEqual({ result: "pass" });
  });

  it("refuses a comment list with a row that has no user key, as gh returns it", () => {
    const comments = commentsOf([
      rowOf(AGREE, { login: "owner", type: "User" }),
      rowOf("looks good", undefined),
    ]);
    expect(() => check(comments, TRUST)).toThrow(JudgeError);
  });
});
