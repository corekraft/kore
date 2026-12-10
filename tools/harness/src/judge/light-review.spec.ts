import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import { current } from "./checks.js";
import { review, view } from "./checks-support.js";
import { lightReview } from "./light-review.js";

vi.mock("../sender/index.js");
vi.mock("./checks.js");

beforeEach(() => {
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(current).mockReturnValue(true);
});

describe("lightReview passes a light pull request unless a failed verdict is on its current head", () => {
  it("passes a light pull request with no principles-review comment", () => {
    expect(lightReview(view())).toEqual({ result: "pass" });
    expect(current).not.toHaveBeenCalled();
  });

  it("fails a light pull request whose current head has a failed verdict, from any author", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    expect(lightReview(view({ comments }))).toEqual({
      result: "fail",
      detail:
        "2 violations. Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.",
    });
  });

  it("passes a light pull request on a failed verdict that is not on its current head", () => {
    vi.mocked(current).mockReturnValue(false);
    const comments = [
      review(
        "principles-review: 2 violations",
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(lightReview(view({ comments }))).toEqual({ result: "pass" });
  });

  it("reads each verdict without its sender line before it judges the head", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    vi.mocked(withoutSender).mockReturnValue(
      "principles-review: No violations.",
    );

    expect(lightReview(view({ comments }))).toEqual({ result: "pass" });
    expect(withoutSender).toHaveBeenCalledWith(
      "principles-review: 2 violations",
    );
  });
});
