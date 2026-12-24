import { describe, expect, it } from "vitest";
import { parsePrComments } from "./pr-comments.js";
import { trustedPrComments } from "./trusted-comments.js";

const TRUST = { owner: "junners" };

const APP_COMMENT = {
  body: "sender: principles-review pr5733-review (review post)\nprinciples-review: No violations.",
  created_at: "2026-11-14T11:00:00Z",
  user: { login: "kore-reviewer[bot]", id: 271, type: "Bot" },
  performed_via_github_app: { slug: "kore-reviewer" },
};

const USER_COMMENT = {
  body: "looks good",
  created_at: "2026-11-14T12:00:00Z",
  user: { login: "junners", id: 6131635, type: "User" },
  performed_via_github_app: null,
};

describe("parsePrComments reads a REST comment's account", () => {
  it("reads the REST login, the account type and the App slug of a bot comment", () => {
    expect(parsePrComments(JSON.stringify([[APP_COMMENT]]))).toEqual([
      {
        body: APP_COMMENT.body,
        author: "kore-reviewer[bot]",
        type: "Bot",
        appSlug: "kore-reviewer",
        createdAt: "2026-11-14T11:00:00Z",
      },
    ]);
  });

  it("reads a User comment with no App slug", () => {
    expect(parsePrComments(JSON.stringify([[USER_COMMENT]]))).toEqual([
      {
        body: "looks good",
        author: "junners",
        type: "User",
        createdAt: "2026-11-14T12:00:00Z",
      },
    ]);
  });

  it("reads a comment with no user key as having no author, so a list of them is refused", () => {
    const parsed = parsePrComments(
      JSON.stringify([[{ body: "x", created_at: "t" }]]),
    );
    expect(parsed).toEqual([{ body: "x", createdAt: "t" }]);
    expect(parsed?.[0]?.author).toBeUndefined();
    expect(() => trustedPrComments(parsed ?? [], TRUST)).toThrow(
      /no author field/,
    );
  });

  it("reads a comment of a deleted account, whose user is null, as the empty name, which no known account matches", () => {
    const DELETED_ACCOUNT_COMMENT = {
      body: "looks good",
      created_at: "2026-11-14T13:00:00Z",
      user: null,
      performed_via_github_app: null,
    };
    const parsed = parsePrComments(JSON.stringify([[DELETED_ACCOUNT_COMMENT]]));
    expect(parsed?.[0]?.author).toBe("");
    expect(() => trustedPrComments(parsed ?? [], TRUST)).not.toThrow();
    expect(trustedPrComments(parsed ?? [], TRUST)).toEqual([]);
  });
});

describe("parsePrComments reads every page of the comments", () => {
  it("lists the comments of every page in order", () => {
    const pages = JSON.stringify([[APP_COMMENT], [USER_COMMENT]]);
    expect(parsePrComments(pages)?.map((c) => c.author)).toEqual([
      "kore-reviewer[bot]",
      "junners",
    ]);
  });

  it("lists no comments for a PR with none", () => {
    expect(parsePrComments("[[]]")).toEqual([]);
  });
});

describe("parsePrComments refuses output it cannot read", () => {
  it("refuses output that is not JSON", () => {
    expect(parsePrComments("not json")).toBeUndefined();
  });

  it("refuses output that is one page rather than a list of pages", () => {
    expect(parsePrComments(JSON.stringify([APP_COMMENT]))).toBeUndefined();
  });
});

describe("trustedPrComments refuses a list in which any one row fails the shape check", () => {
  it("refuses a list where one row has no user key, beside a row with an account", () => {
    const parsed = parsePrComments(
      JSON.stringify([[USER_COMMENT, { body: "x", created_at: "t" }]]),
    );
    expect(parsed).toHaveLength(2);
    expect(() => trustedPrComments(parsed ?? [], TRUST)).toThrow(
      /no author field/,
    );
  });

  it("refuses a list where one row has an account but no type, beside a sound row", () => {
    const typeless = {
      body: "y",
      created_at: "t",
      user: { login: "junners" },
      performed_via_github_app: null,
    };
    const parsed = parsePrComments(JSON.stringify([[USER_COMMENT, typeless]]));
    expect(parsed).toHaveLength(2);
    expect(() => trustedPrComments(parsed ?? [], TRUST)).toThrow(
      /no type field/,
    );
  });
});
