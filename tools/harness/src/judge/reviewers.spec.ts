import { describe, expect, it } from "vitest";
import { JudgeError } from "./errors.js";
import { isListedReviewer, reviewersFor } from "./reviewers.js";

describe("judge reviewers with no flag", () => {
  it("trusts the configured owner login when no list is configured", () => {
    expect(reviewersFor({ owner: "junners" })).toEqual(["junners"]);
  });

  it("trusts only the reviewerLogins list when one is configured", () => {
    expect(
      reviewersFor({ owner: "junners", configured: ["bot-a", "bot-b"] }),
    ).toEqual(["bot-a", "bot-b"]);
  });

  it("falls back to the owner login when the configured list is empty", () => {
    expect(reviewersFor({ owner: "junners", configured: [] })).toEqual([
      "junners",
    ]);
  });
});

describe("a listed reviewer matches a comment's account", () => {
  const APP_BOT = {
    author: "kore-reviewer[bot]",
    type: "Bot",
    appSlug: "kore-reviewer",
  };

  it("matches a plain login to the account of that name", () => {
    expect(
      isListedReviewer({ author: "junners", type: "User" }, ["junners"]),
    ).toBe(true);
  });

  it("matches an app/<slug> reviewer to that App's bot account", () => {
    expect(isListedReviewer(APP_BOT, ["app/kore-reviewer"])).toBe(true);
  });

  it("refuses a User account with the App's name for an app/<slug> reviewer", () => {
    expect(
      isListedReviewer({ author: "kore-reviewer", type: "User" }, [
        "app/kore-reviewer",
      ]),
    ).toBe(false);
  });

  it("refuses the bot account of another App", () => {
    expect(
      isListedReviewer(
        { author: "kore-judge[bot]", type: "Bot", appSlug: "kore-judge" },
        ["app/kore-reviewer"],
      ),
    ).toBe(false);
  });

  it("refuses a bot account whose App slug is not the slug the reviewer names", () => {
    expect(
      isListedReviewer({ ...APP_BOT, appSlug: "other-app" }, [
        "app/kore-reviewer",
      ]),
    ).toBe(false);
  });

  it("refuses an account whose type is not Bot", () => {
    expect(
      isListedReviewer({ ...APP_BOT, type: "User" }, ["app/kore-reviewer"]),
    ).toBe(false);
  });

  it("matches when any listed reviewer names the account", () => {
    expect(isListedReviewer(APP_BOT, ["junners", "app/kore-reviewer"])).toBe(
      true,
    );
  });
});

describe("judge reviewers with --reviewer", () => {
  it("overrides the configured list and the owner login", () => {
    expect(
      reviewersFor({
        flag: "someone-else",
        owner: "junners",
        configured: ["bot-a"],
      }),
    ).toEqual(["someone-else"]);
  });

  it("splits a comma-separated flag into logins, trimming blanks", () => {
    expect(reviewersFor({ flag: " a , b,,c ", owner: "junners" })).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("refuses a flag that names no login, so a typo never silently widens or narrows trust", () => {
    expect(() => reviewersFor({ flag: " , ", owner: "junners" })).toThrow(
      JudgeError,
    );
  });
});
