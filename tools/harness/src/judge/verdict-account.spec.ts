import { describe, expect, it } from "vitest";
import { judgeProofPosted } from "./verdict-account.js";
const proof = (login: string, type: string, body = "Expand proof: #42") => [
  { author: { login, type }, body, createdAt: "2026-01-02T04:00:00Z" },
];
describe("judgeProofPosted counts the proof line only from the Bot account kore-judge", () => {
  it("counts the Bot account under its App login, and not a User account or a missing type", () => {
    expect(judgeProofPosted(proof("kore-judge[bot]", "Bot"), 42)).toBe(true);
    expect(judgeProofPosted(proof("kore-judge", "User"), 42)).toBe(false);
    expect(judgeProofPosted(proof("kore-judge", ""), 42)).toBe(false);
  });
});
