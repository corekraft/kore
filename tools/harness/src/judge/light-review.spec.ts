import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import { current, type Checks } from "./checks.js";
import { review, view } from "./checks-support.js";
import { lightReview, withLightReview } from "./light-review.js";

vi.mock("../sender/index.js");
vi.mock("./checks.js");

beforeEach(() => {
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(current).mockReturnValue(true);
});

const FIX =
  "Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.";

describe("lightReview passes a light pull request unless a failed verdict is on its current head", () => {
  it("passes a light pull request with no principles-review comment", () => {
    expect(lightReview(view())).toEqual({ result: "pass" });
    expect(current).not.toHaveBeenCalled();
  });

  it("fails a light pull request whose current head has a failed verdict, from any author", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    expect(lightReview(view({ comments }))).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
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

const CHECKS: Checks = {
  ci: { result: "pass" },
  coverage: { result: "missing" },
  principlesReview: { result: "missing" },
};

describe("withLightReview gives a light pull request its light review of principles-review", () => {
  it("passes the principles-review check of a light pull request with no review comment", () => {
    const checks = withLightReview(CHECKS, view(), true);
    expect(checks.principlesReview).toEqual({ result: "pass" });
  });

  it("fails the principles-review check of a light pull request with a failed verdict on its head", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    const checks = withLightReview(CHECKS, view({ comments }), true);
    expect(checks.principlesReview).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("keeps every other check of a light pull request as it was gathered", () => {
    const checks = withLightReview(CHECKS, view(), true);
    expect(checks.ci).toEqual(CHECKS.ci);
    expect(checks.coverage).toEqual(CHECKS.coverage);
  });

  it("returns the gathered checks unchanged for a pull request that is not light", () => {
    expect(withLightReview(CHECKS, view(), false)).toBe(CHECKS);
    expect(current).not.toHaveBeenCalled();
  });
});
