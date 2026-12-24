import { describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import { reviewCheck } from "./checks-review.js";
import { HEAD, OTHER_HEAD, REVIEWERS, review, view } from "./checks-support.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn((body: string) => body),
}));
vi.mock("./verdict-carry.js", () => ({ verdictHeads: vi.fn() }));

describe("reviewCheck passes or fails a trusted verdict", () => {
  it("is missing, with the verdict to post, when no principles-review comment exists", () => {
    expect(
      reviewCheck(view({ comments: [review("looks good")] }), REVIEWERS),
    ).toEqual({
      result: "missing",
      detail:
        "no `principles-review:` comment; run the principles-review agent and post its verdict as `principles-review: No violations.` or `principles-review: <n> violations`",
    });
  });

  it("passes a clean verdict from a listed reviewer made after the head commit", () => {
    const comments = [review("principles-review: No violations.")];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
  });

  it("fails a verdict that names violations, with the verdict as the detail", () => {
    const comments = [review("principles-review: 2 violations")];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "fail",
      detail: "2 violations",
    });
  });

  it("removes a trailing head clause before it compares the verdict", () => {
    const comments = [
      review("principles-review: No violations. (head abc1234)"),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
  });

  it("the newest trusted verdict decides, whatever order the comments come in", () => {
    const comments = [
      review(
        "principles-review: No violations.",
        "reviewer-bot",
        "2026-11-14T12:00:00Z",
      ),
      review(
        "principles-review: 1 violation",
        "reviewer-bot",
        "2026-11-14T11:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
  });
});

describe("reviewCheck counts an app/<slug> reviewer only through its bot account", () => {
  const APP = ["app/kore-reviewer"];
  const botReview = (body: string) => ({
    body,
    author: "kore-reviewer[bot]",
    type: "Bot",
    appSlug: "kore-reviewer",
    createdAt: "2026-11-14T11:00:00Z",
  });

  it("passes a clean verdict from the App's bot account", () => {
    const comments = [botReview("principles-review: No violations.")];
    expect(reviewCheck(view({ comments }), APP)).toEqual({ result: "pass" });
  });

  it("ignores a same-name User account's newer violation", () => {
    const user = {
      body: "principles-review: 2 violations",
      author: "kore-reviewer",
      type: "User",
      createdAt: "2026-11-14T12:00:00Z",
    };
    const comments = [botReview("principles-review: No violations."), user];
    expect(reviewCheck(view({ comments }), APP)).toEqual({ result: "pass" });
  });
});

describe("reviewCheck reads the same verdict with a sender line first", () => {
  const SENDER = "sender: writer fix-x (review post)";

  it("passes a clean verdict behind a sender line, as it passes one without", () => {
    const raw = `${SENDER}\nprinciples-review: No violations.`;
    vi.mocked(withoutSender).mockReturnValueOnce(
      "principles-review: No violations.",
    );
    const comments = [review(raw)];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
    expect(withoutSender).toHaveBeenCalledWith(raw);
  });

  it("fails a verdict behind a sender line with the same detail", () => {
    const raw = `${SENDER}\nprinciples-review: 2 violations`;
    vi.mocked(withoutSender).mockReturnValueOnce(
      "principles-review: 2 violations",
    );
    const comments = [review(raw)];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "fail",
      detail: "2 violations",
    });
    expect(withoutSender).toHaveBeenCalledWith(raw);
  });

  it("does not take a sender line for a verdict of its own", () => {
    const raw = `${SENDER}\nlooks good`;
    vi.mocked(withoutSender).mockReturnValueOnce("looks good");
    const comments = [review(raw)];
    expect(reviewCheck(view({ comments }), REVIEWERS).result).toBe("missing");
    expect(withoutSender).toHaveBeenCalledWith(raw);
  });

  it("trusts a verdict behind a sender line that names the current head, as it trusts one without", () => {
    const raw = `${SENDER}\nprinciples-review: No violations. head ${HEAD.slice(0, 7)}`;
    vi.mocked(withoutSender).mockReturnValueOnce(
      `principles-review: No violations. head ${HEAD.slice(0, 7)}`,
    );
    const comments = [review(raw, "reviewer-bot", "2026-11-14T09:00:00Z")];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
    expect(withoutSender).toHaveBeenCalledWith(raw);
  });
});

describe("reviewCheck refuses a verdict it cannot trust", () => {
  it("does not trust a verdict from an author who is not a listed reviewer", () => {
    const comments = [review("principles-review: No violations.", "someone")];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "unverified",
      detail:
        'no principles-review comment from reviewer-bot for the current head (name it as "head <sha>", or post it after the head commit); rerun the review on the current head',
    });
  });

  it("does not trust a verdict posted before the head commit", () => {
    const comments = [
      review(
        "principles-review: No violations.",
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS).result).toBe(
      "unverified",
    );
  });

  it("trusts a verdict that names the current head, even when it predates the commit", () => {
    const comments = [
      review(
        `principles-review: No violations. head ${HEAD.slice(0, 7)}`,
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS)).toEqual({
      result: "pass",
    });
  });

  it("does not trust a verdict that names an older head, even when it is newer", () => {
    const comments = [review("principles-review: No violations. head 1111111")];
    expect(reviewCheck(view({ comments }), REVIEWERS).result).toBe(
      "unverified",
    );
  });
});

describe("reviewCheck reads a verdict named on a carried head as the head's", () => {
  const EARLIER = OTHER_HEAD.slice(0, 8);
  const CARRIED = [HEAD, OTHER_HEAD];

  it("passes a clean verdict named on a carried head", () => {
    const comments = [
      review(
        `principles-review: No violations. head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS, CARRIED)).toEqual({
      result: "pass",
    });
  });

  it("blocks on a finding named on a carried head that came after the head's pass", () => {
    const comments = [
      review(
        "principles-review: No violations.",
        "reviewer-bot",
        "2026-11-14T11:00:00Z",
      ),
      review(
        `principles-review: 2 violations head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T12:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS, CARRIED)).toEqual({
      result: "fail",
      detail: "2 violations",
    });
  });

  it("keeps a pass on the head ahead of an older finding on a carried head", () => {
    const comments = [
      review(
        `principles-review: 1 violation head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T09:30:00Z",
      ),
      review(
        "principles-review: No violations.",
        "reviewer-bot",
        "2026-11-14T11:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS, CARRIED)).toEqual({
      result: "pass",
    });
  });

  it("does not count a verdict named on an earlier head that is not carried", () => {
    const comments = [
      review(
        `principles-review: No violations. head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(reviewCheck(view({ comments }), REVIEWERS, [HEAD]).result).toBe(
      "unverified",
    );
  });
});

describe("reviewCheck trusts the Reviewer App's verdict once the config names it", () => {
  const APP = ["junners", "app/kore-reviewer"];

  it("passes a clean verdict posted by the Reviewer App's login after the head commit", () => {
    const comments = [
      {
        body: "principles-review: No violations.",
        author: "kore-reviewer[bot]",
        type: "Bot",
        appSlug: "kore-reviewer",
        createdAt: "2026-11-14T11:00:00Z",
      },
    ];
    expect(reviewCheck(view({ comments }), APP)).toEqual({ result: "pass" });
  });

  it("does not trust the same verdict from an App it does not name, nor from a look-alike login", () => {
    const comments = [
      review("principles-review: No violations.", "app/kore-writer"),
      review("principles-review: No violations.", "kore-reviewer"),
    ];
    expect(reviewCheck(view({ comments }), APP)).toEqual({
      result: "unverified",
      detail:
        'no principles-review comment from junners or app/kore-reviewer for the current head (name it as "head <sha>", or post it after the head commit); rerun the review on the current head',
    });
  });
});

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
