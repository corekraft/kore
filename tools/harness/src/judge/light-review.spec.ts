import { describe, expect, it } from "vitest";
import { review, view } from "./checks-support.js";
import { lightReview } from "./light-review.js";

describe("lightReview passes a light pull request unless a failed verdict is on its current head", () => {
  it("passes a light pull request with no principles-review comment", () => {
    expect(lightReview(view())).toEqual({ result: "pass" });
  });

  it("fails a light pull request whose current head has a failed verdict, from any author", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    expect(lightReview(view({ comments }))).toEqual({
      result: "fail",
      detail: "2 violations",
    });
  });

  it("passes a light pull request on a failed verdict posted before the head commit", () => {
    const comments = [
      review(
        "principles-review: 2 violations",
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(lightReview(view({ comments }))).toEqual({ result: "pass" });
  });
});
