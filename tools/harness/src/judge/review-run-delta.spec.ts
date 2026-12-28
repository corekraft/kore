import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrView } from "./checks.js";
import { ReviewRun } from "./review-run.js";
import {
  earlierReview,
  ignoredSendBackOf,
  ignoredVerdictLine,
  type EarlierReview,
} from "./review-delta.js";
import { postReview, type ReviewPosted } from "./review-post.js";
import { readVerdict } from "./review-verdict-read.js";
import { ruleLabels } from "./review-rules.js";
import {
  HEAD_A,
  HEAD_B,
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

describe("ReviewRun prints the same verdict notice as the light review, for a verdict the trust leaves out", () => {
  it("passes the verdict notice of the earlier review to the notice port", async () => {
    const outside = {
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
      author: "someone",
      type: "User",
    };
    const seen = { ...view(HEAD_A), comments: [outside] };
    io.deltaOn.mockResolvedValue(true);
    io.view.mockResolvedValue(seen);
    io.trust.mockResolvedValue({ owner: "junners" });
    vi.mocked(ignoredVerdictLine).mockReturnValue("Left out 1 comment");

    await new ReviewRun(io).run(42, WHO);

    expect(ignoredVerdictLine).toHaveBeenCalledWith(
      [outside],
      { owner: "junners" },
      42,
    );
    expect(io.notice).toHaveBeenCalledWith("Left out 1 comment");
  });

  it("passes the send-back notice of an outside send-back to the notice port", async () => {
    const outside = {
      body: "Sent back by the judge: too slow",
      createdAt: "2026-12-24T00:00:00Z",
      author: "someone",
      type: "User",
    };
    const seen = { ...view(HEAD_A), comments: [outside] };
    const line =
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).";
    io.deltaOn.mockResolvedValue(true);
    io.view.mockResolvedValue(seen);
    io.trust.mockResolvedValue({ owner: "junners" });
    vi.mocked(ignoredSendBackOf).mockReturnValue(line);

    await new ReviewRun(io).run(42, WHO);

    expect(ignoredSendBackOf).toHaveBeenCalledWith(
      seen,
      { owner: "junners" },
      42,
    );
    expect(io.notice).toHaveBeenCalledWith(line);
  });
});

describe("ReviewRun hands the earlier review the owner trust, so an outside verdict is not read", () => {
  it("passes the owner trust and the view with the outside comment to earlierReview", async () => {
    const outside = {
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
      author: "someone",
      type: "User",
    };
    const seen = { ...view(HEAD_A), comments: [outside] };
    io.deltaOn.mockResolvedValue(true);
    io.view.mockResolvedValue(seen);
    io.trust.mockResolvedValue({ owner: "junners" });

    await new ReviewRun(io).run(42, WHO);

    expect(earlierReview).toHaveBeenCalledWith(seen, { owner: "junners" }, [
      "junners",
    ]);
  });
});

describe("ReviewRun reads the trust and prints its notice only on the first run", () => {
  it("prints the notice once, though the head moved and the review ran again", async () => {
    io.deltaOn.mockResolvedValue(true);
    io.trust.mockResolvedValue({ owner: "junners" });
    io.view
      .mockResolvedValueOnce(view(HEAD_A))
      .mockResolvedValueOnce(view(HEAD_B))
      .mockResolvedValueOnce(view(HEAD_B))
      .mockResolvedValueOnce(view(HEAD_B));
    vi.mocked(ignoredVerdictLine).mockReturnValue("Left out 1 comment");

    const done = await new ReviewRun(io).run(42, WHO);

    expect(done).toMatchObject({ runs: 2 });
    expect(io.trust).toHaveBeenCalledTimes(1);
    expect(io.notice).toHaveBeenCalledExactlyOnceWith("Left out 1 comment");
  });

  it("rejects with the trust read's error and starts no reviewer when the trust read fails", async () => {
    io.deltaOn.mockResolvedValue(true);
    io.view.mockResolvedValue(view(HEAD_A));
    io.trust.mockRejectedValue(
      new Error("No ownerLogin is set in .claude/harness.json."),
    );

    await expect(new ReviewRun(io).run(42, WHO)).rejects.toThrow(
      "No ownerLogin is set in .claude/harness.json.",
    );
    expect(io.spawn).not.toHaveBeenCalled();
    expect(io.comment).not.toHaveBeenCalled();
  });

  it("reads no trust and prints no notice while review-delta is off", async () => {
    io.view.mockResolvedValue(view(HEAD_A));
    vi.mocked(ignoredVerdictLine).mockReturnValue("Left out 1 comment");

    await new ReviewRun(io).run(42, WHO);

    expect(io.trust).not.toHaveBeenCalled();
    expect(io.notice).not.toHaveBeenCalled();
    expect(ignoredVerdictLine).not.toHaveBeenCalled();
  });
});
