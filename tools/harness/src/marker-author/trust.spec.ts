import { describe, expect, it } from "vitest";
import { KNOWN_APP_LOGINS } from "./known-accounts.js";
import { isTrusted, trustedAuthor, trustedComments } from "./trust.js";

const OWNER = "junners";

describe("isTrusted", () => {
  it("counts every item when no trust is set, so a flag-off reader counts what it counted before", () => {
    expect(isTrusted({ author: null }, undefined)).toBe(true);
    expect(isTrusted({}, undefined)).toBe(true);
  });

  it("counts an item whose author is the trusted owner", () => {
    expect(
      isTrusted({ author: { login: OWNER, type: "User" } }, { owner: OWNER }),
    ).toBe(true);
  });

  it("does not count an item whose author is outside the trusted set", () => {
    expect(
      isTrusted(
        { author: { login: "someone", type: "User" } },
        { owner: OWNER },
      ),
    ).toBe(false);
  });

  it("does not count an item with no author once trust is set", () => {
    expect(isTrusted({ author: null }, { owner: OWNER })).toBe(false);
    expect(isTrusted({}, { owner: OWNER })).toBe(false);
  });
});

describe("trustedAuthor", () => {
  it("trusts the configured owner login when it is a User", () => {
    expect(trustedAuthor({ login: OWNER, type: "User" }, OWNER)).toBe(true);
  });

  it("does not trust another User, even one whose login looks like the owner's", () => {
    expect(trustedAuthor({ login: "junners2", type: "User" }, OWNER)).toBe(
      false,
    );
    expect(trustedAuthor({ login: "Junners", type: "User" }, OWNER)).toBe(
      false,
    );
  });

  it("does not trust the owner login when its type is Bot", () => {
    expect(trustedAuthor({ login: OWNER, type: "Bot" }, OWNER)).toBe(false);
  });

  it("trusts each known app login when its type is Bot", () => {
    for (const login of KNOWN_APP_LOGINS) {
      expect(trustedAuthor({ login, type: "Bot" }, OWNER)).toBe(true);
    }
  });

  it("names exactly the four kore app logins, each with its [bot] suffix", () => {
    expect([...KNOWN_APP_LOGINS].sort()).toEqual([
      "kore-judge[bot]",
      "kore-orchestrator[bot]",
      "kore-reviewer[bot]",
      "kore-writer[bot]",
    ]);
  });

  it("does not trust an app by its bare slug, even as a Bot", () => {
    expect(trustedAuthor({ login: "kore-writer", type: "Bot" }, OWNER)).toBe(
      false,
    );
  });

  it("does not trust github-actions[bot] or any other Bot", () => {
    expect(
      trustedAuthor({ login: "github-actions[bot]", type: "Bot" }, OWNER),
    ).toBe(false);
    expect(
      trustedAuthor({ login: "dependabot[bot]", type: "Bot" }, OWNER),
    ).toBe(false);
  });

  it("does not trust a kore app login whose type is User", () => {
    expect(
      trustedAuthor({ login: "kore-writer[bot]", type: "User" }, OWNER),
    ).toBe(false);
  });

  it("ignores a null or missing author", () => {
    expect(trustedAuthor(null, OWNER)).toBe(false);
    expect(trustedAuthor(undefined, OWNER)).toBe(false);
  });

  it("ignores an author whose login is empty", () => {
    expect(trustedAuthor({ login: "", type: "User" }, OWNER)).toBe(false);
  });
});

describe("trustedComments", () => {
  const comments = [
    { body: "owner", author: { login: OWNER, type: "User" } },
    { body: "writer", author: { login: "kore-writer[bot]", type: "Bot" } },
    { body: "other", author: { login: "someone", type: "User" } },
    { body: "slug", author: { login: "kore-writer", type: "Bot" } },
    { body: "gone", author: null },
  ];

  it("keeps every comment when no trust is given, so the flag-off path is unchanged", () => {
    expect(trustedComments(comments, undefined)).toEqual(comments);
  });

  it("keeps only comments from trusted authors, in their order", () => {
    expect(
      trustedComments(comments, { owner: OWNER }).map(({ body }) => body),
    ).toEqual(["owner", "writer"]);
  });

  it("drops a comment with a null author without refusing the rest", () => {
    expect(
      trustedComments([{ body: "gone", author: null }], { owner: OWNER }),
    ).toEqual([]);
  });
});
