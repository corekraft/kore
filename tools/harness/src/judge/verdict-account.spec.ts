import { describe, expect, it } from "vitest";
import { judgeProofPosted } from "./verdict-account.js";

const AT = "2026-01-02T04:00:00Z";

const comment = (login: string, type: string, body = "Expand proof: #42") => ({
  author: { login, type },
  body,
  createdAt: AT,
});

describe("judgeProofPosted counts the proof line only from the Bot account kore-judge", () => {
  it("is true for the proof line of the Bot account kore-judge, under its App login", () => {
    expect(judgeProofPosted([comment("kore-judge[bot]", "Bot")], 42)).toBe(
      true,
    );
  });

  it("finds the proof line among the other lines of a comment", () => {
    const body = "sender: judge expand-proof\nExpand proof: #42";
    expect(judgeProofPosted([comment("kore-judge", "Bot", body)], 42)).toBe(
      true,
    );
  });

  it("is false for the proof line of a User account named kore-judge", () => {
    expect(judgeProofPosted([comment("kore-judge", "User")], 42)).toBe(false);
  });

  it("is false for the proof line of an author with no account type", () => {
    expect(judgeProofPosted([comment("kore-judge", "")], 42)).toBe(false);
  });

  it("is false for the proof line of another account, even a User account", () => {
    expect(judgeProofPosted([comment("junners", "User")], 42)).toBe(false);
  });

  it("is false for the proof line of another expand PR", () => {
    expect(
      judgeProofPosted([comment("kore-judge", "Bot", "Expand proof: #7")], 42),
    ).toBe(false);
  });

  it("is false with no comments", () => {
    expect(judgeProofPosted([], 42)).toBe(false);
  });
});
