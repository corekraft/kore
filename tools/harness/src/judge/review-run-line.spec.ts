import { describe, expect, it } from "vitest";
import { reviewRunLine, reviewRunLineOf } from "./review-run-line.js";

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const BUNDLE = "1111222233334444555566667777888899990000";

describe("reviewRunLine names the worktree, its HEAD and the bundle that made the review", () => {
  it("formats the line with the branch, the full HEAD and the bundle commit", () => {
    expect(reviewRunLine("fix-x", HEAD, BUNDLE)).toBe(
      `review-run: worktree fix-x at ${HEAD}, bundle ${BUNDLE}`,
    );
  });

  it("names the bundle none when the bundle carries no commit stamp", () => {
    expect(reviewRunLine("fix-x", HEAD, undefined)).toBe(
      `review-run: worktree fix-x at ${HEAD}, bundle none`,
    );
  });
});

describe("reviewRunLineOf reads the line from a posted verdict", () => {
  it("reads the branch, the HEAD and the bundle from the line among the verdict lines", () => {
    const body = `principles-review: No violations. (head abc1234d)\n${reviewRunLine("fix-x", HEAD, BUNDLE)}`;

    expect(reviewRunLineOf(body)).toEqual({
      branch: "fix-x",
      head: HEAD,
      bundle: BUNDLE,
    });
  });

  it("reads a branch name with a slash", () => {
    const body = reviewRunLine("feature/fix-x", HEAD, BUNDLE);

    expect(reviewRunLineOf(body)?.branch).toBe("feature/fix-x");
  });

  it("is undefined for a verdict with no line, as every verdict posted before the line is", () => {
    expect(
      reviewRunLineOf("principles-review: No violations. (head abc1234d)"),
    ).toBeUndefined();
  });

  it("is undefined for a line whose HEAD is not a full commit", () => {
    expect(
      reviewRunLineOf("review-run: worktree fix-x at abc1234, bundle none"),
    ).toBeUndefined();
  });
});
