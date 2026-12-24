import { describe, expect, it } from "vitest";
import { JudgeError } from "./errors.js";
import { trustedPrComments } from "./trusted-comments.js";

const TRUST = { owner: "junners" };
const from = (author: string, type: string | undefined) => ({
  body: "text",
  author,
  type,
  createdAt: "2026-12-01T10:00:00Z",
});

describe("trustedPrComments keeps every comment while marker-known-authors is off", () => {
  it("returns the comments as they are when there is no trust", () => {
    const comments = [from("someone", undefined), from("junners", "User")];
    expect(trustedPrComments(comments, undefined)).toBe(comments);
  });
});

describe("trustedPrComments keeps a comment only from a known account", () => {
  it("keeps the owner as a user and a kore app as a bot", () => {
    const kept = trustedPrComments(
      [from("junners", "User"), from("kore-judge[bot]", "Bot")],
      TRUST,
    );
    expect(kept.map((c) => c.author)).toEqual(["junners", "kore-judge[bot]"]);
  });

  it("drops a user named as an app, an unlisted bot and an app login without its suffix", () => {
    const kept = trustedPrComments(
      [
        from("kore-judge[bot]", "User"),
        from("github-actions[bot]", "Bot"),
        from("kore-judge", "Bot"),
      ],
      TRUST,
    );
    expect(kept).toEqual([]);
  });
});

describe("trustedPrComments refuses a comment list that carries no author type", () => {
  it("refuses, and names the missing type field", () => {
    expect(() =>
      trustedPrComments([from("junners", undefined)], TRUST),
    ).toThrow(JudgeError);
    expect(() =>
      trustedPrComments([from("junners", undefined)], TRUST),
    ).toThrow(/no type field/);
  });
});
