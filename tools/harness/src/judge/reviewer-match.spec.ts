import { describe, expect, it } from "vitest";
import { isReviewer } from "./reviewer-match.js";

const APP_BOT = {
  author: "kore-reviewer[bot]",
  type: "Bot",
  appSlug: "kore-reviewer",
};

describe("isReviewer matches an app/<slug> entry only to that App's bot account", () => {
  it("counts the App's bot account, named by its REST login, its Bot type and its App slug", () => {
    expect(isReviewer(APP_BOT, ["junners", "app/kore-reviewer"])).toBe(true);
  });

  it("does not count a User account that has the App's name", () => {
    expect(
      isReviewer({ author: "kore-reviewer", type: "User" }, [
        "junners",
        "app/kore-reviewer",
      ]),
    ).toBe(false);
  });

  it("does not count another App's bot account", () => {
    expect(
      isReviewer(
        { author: "kore-writer[bot]", type: "Bot", appSlug: "kore-writer" },
        ["app/kore-reviewer"],
      ),
    ).toBe(false);
  });

  it("does not count a bot account whose App slug differs from the entry's", () => {
    expect(
      isReviewer(
        { author: "kore-reviewer[bot]", type: "Bot", appSlug: "other-app" },
        ["app/kore-reviewer"],
      ),
    ).toBe(false);
  });

  it("does not count a comment whose account type is missing", () => {
    expect(
      isReviewer({ author: "kore-reviewer[bot]" }, ["app/kore-reviewer"]),
    ).toBe(false);
  });
});

describe("isReviewer matches a plain login only to the account with that login", () => {
  it("counts a User account with a listed login", () => {
    expect(isReviewer({ author: "junners", type: "User" }, ["junners"])).toBe(
      true,
    );
  });

  it("does not count the App's bot account for a plain login of the same name", () => {
    expect(isReviewer(APP_BOT, ["kore-reviewer"])).toBe(false);
  });

  it("does not count an account whose login is not listed", () => {
    expect(isReviewer({ author: "someone", type: "User" }, ["junners"])).toBe(
      false,
    );
  });
});
