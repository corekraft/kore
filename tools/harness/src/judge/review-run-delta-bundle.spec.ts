import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrView } from "./checks.js";
import { reviewerBrief, ReviewRun } from "./review-run.js";
import { earlierReview, type EarlierReview } from "./review-delta.js";
import { postReview, type ReviewPosted } from "./review-post.js";
import { readVerdict } from "./review-verdict-read.js";
import { ruleLabels } from "./review-rules.js";
import {
  BUNDLE,
  EARLIER,
  EARLIER_FULL,
  EARLIER_LINE,
  HEAD_A,
  NOW_LINE,
  WHO,
  ports,
  view,
} from "./review-run-delta-support.js";

let io: ReturnType<typeof ports>;

vi.mock("./review-post.js", () => ({
  postReview:
    vi.fn<
      (
        request: { pr: number; findings: readonly string[]; dryRun: boolean },
        view: PrView,
        comment: (body: string) => Promise<string>,
      ) => Promise<ReviewPosted>
    >(),
}));
vi.mock("./review-delta.js", () => ({
  earlierReview:
    vi.fn<
      (
        view: PrView,
        trust: unknown,
        reviewers: readonly string[],
      ) => EarlierReview | undefined
    >(),
  ignoredSendBackOf: vi.fn(() => undefined),
  ignoredVerdictLine: vi.fn(() => undefined),
}));
vi.mock("./review-verdict-read.js", () => ({
  readVerdict: vi.fn<(text: string) => string[] | undefined>(),
}));
vi.mock("./review-rules.js", () => ({
  ruleLabels: vi.fn<(findings: readonly string[]) => string[]>(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ruleLabels).mockReturnValue([]);
  io = ports();
  io.wait.mockResolvedValue({ outcome: "done" });
  io.read.mockResolvedValue("PANE");
  io.deltaOn.mockResolvedValue(false);
  io.runLine.mockResolvedValue(NOW_LINE);
  io.bundleSound.mockResolvedValue({ sound: true });
  io.listedReviewers.mockResolvedValue(["junners"]);
  vi.mocked(earlierReview).mockReturnValue(undefined);
  vi.mocked(readVerdict).mockReturnValue([]);
  vi.mocked(postReview).mockResolvedValue({
    pr: 42,
    head: "aaaaaaaa",
    verdict: "No violations.",
    count: 0,
    body: "BODY",
    posted: true,
    url: "https://example.test/c",
  });
});

describe("ReviewRun reads the whole difference against main when the earlier verdict fails the gate's bundle check", () => {
  beforeEach(() => {
    io.view.mockResolvedValue(view(HEAD_A));
    io.deltaOn.mockResolvedValue(true);
  });

  it("gives the full review, with no re-review brief, when the earlier verdict has no review-run line", async () => {
    vi.mocked(earlierReview).mockReturnValue({ ...EARLIER, line: undefined });
    await new ReviewRun(io).run(42, WHO);
    expect(io.spawn.mock.calls[0]?.[1]).toBe(reviewerBrief(42, HEAD_A));
    expect(io.record).toHaveBeenNthCalledWith(1, 42, "started:aaaaaaaa");
  });

  it("gives the full review when the earlier line's bundle is not the harness of the merge base", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    io.bundleSound.mockResolvedValue({ sound: false });
    await new ReviewRun(io).run(42, WHO);
    expect(io.bundleSound).toHaveBeenCalledWith(BUNDLE, EARLIER_FULL);
    expect(io.spawn.mock.calls[0]?.[1]).toBe(reviewerBrief(42, HEAD_A));
    expect(io.notice).not.toHaveBeenCalled();
  });

  it("gives the full review and names git's failure in a notice, when git cannot check the bundle", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    io.bundleSound.mockResolvedValue({
      sound: false,
      gitError:
        "git could not find the merge base of the head and origin/main: fatal",
    });
    await new ReviewRun(io).run(42, WHO);
    expect(io.notice).toHaveBeenCalledExactlyOnceWith(
      "Full review of PR #42, because git could not find the merge base of the head and origin/main: fatal. Run `git fetch origin`, then rerun `harness review run 42`.",
    );
    expect(io.spawn.mock.calls[0]?.[1]).toBe(reviewerBrief(42, HEAD_A));
  });

  it("gives the full review when the earlier line names another head than the earlier verdict", async () => {
    vi.mocked(earlierReview).mockReturnValue({
      ...EARLIER,
      line: { ...EARLIER_LINE, head: HEAD_A },
    });
    await new ReviewRun(io).run(42, WHO);
    expect(io.bundleSound).not.toHaveBeenCalled();
    expect(io.spawn.mock.calls[0]?.[1]).toBe(reviewerBrief(42, HEAD_A));
  });

  it("keeps the re-review brief when the earlier line names its head and its bundle is the merge base's harness", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    expect(io.spawn.mock.calls[0]?.[1]).toMatch(/This is a re-review/);
  });

  it("asks for the earlier verdict only among the configured reviewers, when this session names no reviewer", async () => {
    io.deltaOn.mockResolvedValue(true);
    io.reviewers.mockResolvedValue(undefined);
    io.listedReviewers.mockResolvedValue(["junners", "app/kore-reviewer"]);
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    expect(earlierReview).toHaveBeenCalledWith(expect.anything(), undefined, [
      "junners",
      "app/kore-reviewer",
    ]);
  });

  it("posts the verdict with the review-run line of this worktree", async () => {
    io.view.mockResolvedValue(view(HEAD_A));
    await new ReviewRun(io).run(42, WHO);
    expect(postReview).toHaveBeenCalledWith(
      expect.objectContaining({ runLine: NOW_LINE }),
      expect.anything(),
      expect.anything(),
    );
  });
});
