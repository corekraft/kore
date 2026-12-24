import { describe, expect, it } from "vitest";
import { reviewCheck } from "./checks-review.js";
import { lightReview } from "./light-review.js";
import { HEAD, view } from "./checks-support.js";
import { JudgeError } from "./errors.js";
import { parsePrComments } from "./pr-comments.js";

describe("reviewCheck applies the row rules of the trust filter to the rows gh returns", () => {
  const TRUST = { owner: "junners" };
  const VERDICT = "principles-review: No violations.";
  const at = "2026-11-14T11:00:00Z";
  const parsedOf = (rows: unknown[]) => {
    const comments = parsePrComments(JSON.stringify([rows]));
    if (comments === undefined) {
      throw new Error("the rows did not parse");
    }
    return comments;
  };

  it("refuses a comment list with a row that has no user key, as gh returns it", () => {
    const rows = [
      {
        body: VERDICT,
        created_at: at,
        user: { login: "junners", type: "User" },
      },
      { body: "looks good", created_at: at },
    ];
    expect(() =>
      reviewCheck(
        view({ comments: parsedOf(rows) }),
        ["junners"],
        [HEAD],
        TRUST,
      ),
    ).toThrow(JudgeError);
  });

  it("does not count a verdict whose user is null, as gh returns it", () => {
    const rows = [{ body: VERDICT, created_at: at, user: null }];
    expect(
      reviewCheck(
        view({ comments: parsedOf(rows) }),
        ["junners"],
        [HEAD],
        TRUST,
      ),
    ).toEqual(expect.objectContaining({ result: "missing" }));
  });

  it("refuses a comment list whose account has no type, as gh returns it", () => {
    const rows = [
      {
        body: VERDICT,
        created_at: at,
        user: { login: "junners", type: "User" },
      },
      { body: "looks good", created_at: at, user: { login: "junners" } },
    ];
    expect(() =>
      reviewCheck(
        view({ comments: parsedOf(rows) }),
        ["junners"],
        [HEAD],
        TRUST,
      ),
    ).toThrow(JudgeError);
  });
});

describe("lightReview applies the row rules of the trust filter to the rows gh returns", () => {
  it("refuses a light verdict list with a row that has no user key, as gh returns it", () => {
    const rows = [
      {
        body: "principles-review: No violations.",
        created_at: "2026-11-14T11:00:00Z",
        user: { login: "junners", type: "User" },
      },
      { body: "looks good", created_at: "2026-11-14T11:00:00Z" },
    ];
    const comments = parsePrComments(JSON.stringify([rows]));
    expect(() =>
      lightReview(view({ comments: comments ?? [] }), [HEAD], {
        owner: "junners",
      }),
    ).toThrow(JudgeError);
  });
});
