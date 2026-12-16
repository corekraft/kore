import { describe, expect, it } from "vitest";
import { judgeProofPosted } from "./verdict-account.js";

const proof = (login: string, type: string, body = "Expand proof: #42") => [
  { author: { login, type }, body, createdAt: "2026-01-02T04:00:00Z" },
];

describe("judgeProofPosted counts the proof line only from the Bot account kore-judge", () => {
  it("is true for the proof line of the Bot account kore-judge, under its App login", () => {
    expect(judgeProofPosted(proof("kore-judge[bot]", "Bot"), 42)).toBe(true);
  });

  it("is false for the proof line of a User account named kore-judge", () => {
    expect(judgeProofPosted(proof("kore-judge", "User"), 42)).toBe(false);
  });

  it("is false for the proof line of an author with no account type", () => {
    expect(judgeProofPosted(proof("kore-judge", ""), 42)).toBe(false);
  });
});
