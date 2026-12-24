import { describe, expect, it, vi } from "vitest";
import { reviewCheck } from "./checks-review.js";
import { HEAD, review, view } from "./checks-support.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn((body: string) => body),
}));
vi.mock("./verdict-carry.js", () => ({ verdictHeads: vi.fn() }));

describe("reviewCheck takes a verdict only from a trusted account while marker-known-authors is on", () => {
  const TRUST = { owner: "junners" };
  const typed = (body: string, author: string, type: string) => ({
    ...review(body, author),
    type,
  });

  it("does not pass on a clean verdict from a bot that is named as the owner", () => {
    const comments = [
      typed("principles-review: No violations.", "junners", "Bot"),
    ];
    expect(reviewCheck(view({ comments }), ["junners"], [HEAD], TRUST)).toEqual(
      expect.objectContaining({ result: "missing" }),
    );
  });

  it("passes on the same clean verdict from the owner's user account", () => {
    const comments = [
      typed("principles-review: No violations.", "junners", "User"),
    ];
    expect(reviewCheck(view({ comments }), ["junners"], [HEAD], TRUST)).toEqual(
      { result: "pass" },
    );
  });
});
