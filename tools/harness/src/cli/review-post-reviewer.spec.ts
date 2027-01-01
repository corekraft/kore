import { beforeEach, describe, expect, it, vi } from "vitest";
import { postReview, type PrView, type ReviewPosted } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { reviewPostRun } from "./review-commands.js";
import type { ReviewIo } from "./review-gh.js";

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./review-run-command.js", () => ({ reviewRunRun: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  findingsFrom: vi.fn(() => []),
  ruleLabels: vi.fn(() => []),
  postReview: vi.fn<(...args: unknown[]) => Promise<ReviewPosted>>(),
  requirePresentHead: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  senderFrom: vi.fn(() => ({ command: "review post" })),
}));
vi.mock("./judge-shared.js", () => ({
  prNumber: vi.fn(() => 42),
  failed: vi.fn(),
}));

const posted: ReviewPosted = {
  pr: 42,
  head: "abc1234d",
  verdict: "No violations.",
  count: 0,
  body: "principles-review: No violations. (head abc1234d)",
  posted: true,
};

const FULL_HEAD = `abc1234d${"0".repeat(32)}`;

function fixture(reviewers: readonly string[] | undefined) {
  const io = {
    view: vi
      .fn<(pr: number) => Promise<PrView>>()
      .mockResolvedValue({ headSha: FULL_HEAD } as unknown as PrView),
    identity: vi.fn(),
    reviewers: vi.fn(() => Promise.resolve(reviewers)),
    comment: vi.fn<(pr: number, body: string) => Promise<string>>(),
    record: vi.fn(),
  };
  const context = {
    operand: "42",
    options: { head: FULL_HEAD, none: true },
    json: false,
    deps: { stdin: () => Promise.resolve(""), stdout: vi.fn(), env: {} },
  } as unknown as CommandContext;
  return { context, io, load: () => Promise.resolve(io as ReviewIo) };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(postReview).mockResolvedValue(posted);
});

describe("review post counts a verdict as already posted only from the Reviewer the session names", () => {
  it("passes the named Reviewer to the already-posted check", async () => {
    const f = fixture(["app/kore-reviewer"]);
    await reviewPostRun(f.context, f.load);
    expect(postReview).toHaveBeenCalledWith(
      expect.objectContaining({ reviewers: ["app/kore-reviewer"] }),
      expect.anything(),
      expect.any(Function),
    );
  });

  it("passes no Reviewer and makes no Reviewer token when the session names none", async () => {
    const f = fixture(undefined);
    await reviewPostRun(f.context, f.load);
    expect(postReview).toHaveBeenCalledWith(
      expect.not.objectContaining({ reviewers: expect.anything() }),
      expect.anything(),
      expect.any(Function),
    );
    expect(f.io.identity).not.toHaveBeenCalled();
  });
});
