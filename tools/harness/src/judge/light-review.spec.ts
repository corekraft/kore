import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import { currentOn, type Checks } from "./checks.js";
import { carriedHeads, earlierHeadsOf } from "./checks-review.js";
import { HEAD, OTHER_HEAD, review, view } from "./checks-support.js";
import { lightHeadsOf, lightReview, withLightReview } from "./light-review.js";
import { trustedPrComments } from "./trusted-comments.js";

vi.mock("../sender/index.js");
vi.mock("./checks.js");
vi.mock("./checks-review.js");
vi.mock("./trusted-comments.js");

const TRUST = { owner: "junners" };

beforeEach(() => {
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(currentOn).mockReturnValue(true);
  vi.mocked(trustedPrComments).mockImplementation((comments) => comments);
});

const FIX =
  "Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.";
const HEADS = [HEAD];
const CARRIED = [HEAD, OTHER_HEAD];
const ON_CARRIED_HEAD = (
  _view: unknown,
  _comment: unknown,
  heads: readonly string[],
) => heads.includes(OTHER_HEAD);

describe("lightReview passes a light pull request unless a failed verdict is on a head it counts", () => {
  it("passes a light pull request with no principles-review comment", () => {
    expect(lightReview(view(), HEADS, undefined)).toEqual({ result: "pass" });
    expect(currentOn).not.toHaveBeenCalled();
  });

  it("fails a light pull request whose current head has a failed verdict, from any author", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    expect(lightReview(view({ comments }), HEADS, undefined)).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("fails a light pull request on a failed verdict on a carried earlier head", () => {
    vi.mocked(currentOn).mockImplementation(ON_CARRIED_HEAD);
    const comments = [review("principles-review: 2 violations", "someone")];
    expect(lightReview(view({ comments }), CARRIED, undefined)).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
    expect(currentOn).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      CARRIED,
    );
  });

  it("passes a light pull request on a failed verdict that is not on its current head", () => {
    vi.mocked(currentOn).mockReturnValue(false);
    const comments = [
      review(
        "principles-review: 2 violations",
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(lightReview(view({ comments }), HEADS, undefined)).toEqual({
      result: "pass",
    });
  });

  it("passes a light pull request whose verdicts the trusted filter leaves out, having given the filter the trust", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    vi.mocked(trustedPrComments).mockReturnValue([]);
    expect(lightReview(view({ comments }), HEADS, TRUST)).toEqual({
      result: "pass",
    });
    expect(trustedPrComments).toHaveBeenCalledWith(comments, TRUST);
  });

  it("fails a light pull request on the failed verdict the trusted filter keeps", () => {
    const kept = review("principles-review: 2 violations", "junners");
    vi.mocked(trustedPrComments).mockReturnValue([kept]);
    expect(lightReview(view({ comments: [kept] }), HEADS, TRUST)).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("reads each verdict without its sender line before it judges the head", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    vi.mocked(withoutSender).mockReturnValue(
      "principles-review: No violations.",
    );

    expect(lightReview(view({ comments }), HEADS, undefined)).toEqual({
      result: "pass",
    });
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

describe("lightHeadsOf gives the heads the verdict carry counts for the pull request", () => {
  it("asks for the carried heads of the head, from the earlier heads its reviewers named", async () => {
    const pr = view();
    const runner = { run: vi.fn() };
    const scope = { runner, root: "/repo", repo: "o/r" };
    const carry = { base: "main", carryOn: true };
    vi.mocked(earlierHeadsOf).mockReturnValue([OTHER_HEAD]);
    vi.mocked(carriedHeads).mockResolvedValue([HEAD, OTHER_HEAD]);

    expect(
      await lightHeadsOf(scope, pr, ["reviewer-bot"], carry, undefined),
    ).toEqual([HEAD, OTHER_HEAD]);
    expect(earlierHeadsOf).toHaveBeenCalledExactlyOnceWith(
      pr,
      ["reviewer-bot"],
      undefined,
    );
    expect(carriedHeads).toHaveBeenCalledExactlyOnceWith(
      scope,
      HEAD,
      [OTHER_HEAD],
      carry,
    );
  });
});

describe("withLightReview gives a light pull request its light review of principles-review", () => {
  it("passes the principles-review check of a light pull request with no review comment", () => {
    const checks = withLightReview(CHECKS, view(), true, HEADS, undefined);
    expect(checks.principlesReview).toEqual({ result: "pass" });
  });

  it("fails the principles-review check of a light pull request with a failed verdict on its head", () => {
    const comments = [review("principles-review: 2 violations", "someone")];
    const checks = withLightReview(
      CHECKS,
      view({ comments }),
      true,
      HEADS,
      undefined,
    );
    expect(checks.principlesReview).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("fails the principles-review check of a light pull request with a failed verdict on a carried earlier head", () => {
    vi.mocked(currentOn).mockImplementation(ON_CARRIED_HEAD);
    const comments = [review("principles-review: 2 violations", "someone")];
    const checks = withLightReview(
      CHECKS,
      view({ comments }),
      true,
      CARRIED,
      undefined,
    );
    expect(checks.principlesReview).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("keeps every other check of a light pull request as it was gathered", () => {
    const checks = withLightReview(CHECKS, view(), true, HEADS, undefined);
    expect(checks.ci).toEqual(CHECKS.ci);
    expect(checks.coverage).toEqual(CHECKS.coverage);
  });

  it("returns the gathered checks unchanged for a pull request that is not light", () => {
    expect(withLightReview(CHECKS, view(), false, HEADS, undefined)).toBe(
      CHECKS,
    );
    expect(currentOn).not.toHaveBeenCalled();
  });
});
