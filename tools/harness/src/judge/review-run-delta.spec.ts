import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrView } from "./checks.js";
import { reviewerBrief, ReviewRun, type ReviewPorts } from "./review-run.js";
import { earlierReview, type EarlierReview } from "./review-delta.js";
import { postReview, type ReviewPosted } from "./review-post.js";
import { readVerdict } from "./review-verdict-read.js";
import { ruleLabels } from "./review-rules.js";
import type { Sender } from "../sender/index.js";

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
        reviewers: readonly string[] | undefined,
      ) => EarlierReview | undefined
    >(),
}));
vi.mock("./review-verdict-read.js", () => ({
  readVerdict: vi.fn<(text: string) => string[] | undefined>(),
}));
vi.mock("./review-rules.js", () => ({
  ruleLabels: vi.fn<(findings: readonly string[]) => string[]>(),
}));

const HEAD_A = "aaaaaaaa11111111aaaaaaaa11111111aaaaaaaa";
const WHO: Sender = { command: "review run" };
const view = (headSha: string): PrView => ({
  baseSha: "",
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha,
  rollup: [],
});

let io: ReturnType<typeof ports>;
function ports() {
  return {
    view: vi.fn<ReviewPorts["view"]>(),
    deltaOn: vi.fn<ReviewPorts["deltaOn"]>(),
    reviewers: vi.fn<ReviewPorts["reviewers"]>(),
    comment: vi.fn<ReviewPorts["comment"]>(),
    spawn: vi.fn<ReviewPorts["spawn"]>(),
    wait: vi.fn<ReviewPorts["wait"]>(),
    read: vi.fn<ReviewPorts["read"]>(),
    close: vi.fn<ReviewPorts["close"]>(),
    record: vi.fn<ReviewPorts["record"]>(),
    runLine: vi.fn<ReviewPorts["runLine"]>(),
    bundleSound: vi.fn<ReviewPorts["bundleSound"]>(),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ruleLabels).mockReturnValue([]);
  io = ports();
  io.wait.mockResolvedValue({ outcome: "done" });
  io.read.mockResolvedValue("PANE");
  io.deltaOn.mockResolvedValue(false);
  io.runLine.mockResolvedValue(NOW_LINE);
  io.bundleSound.mockResolvedValue(true);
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

const EARLIER_FULL = "bbbbbbbb33333333bbbbbbbb33333333bbbbbbbb";
const BUNDLE = "cccccccc44444444cccccccc44444444cccccccc";
const EARLIER_LINE = { branch: "fix-x", head: EARLIER_FULL, bundle: BUNDLE };
const NOW_LINE = `review-run: worktree fix-x at ${HEAD_A}, bundle ${BUNDLE}`;
const EARLIER: EarlierReview = {
  head: "bbbbbbbb",
  findings: ["a.ts:1 | rule | wrong | fix", "b.ts:2 | rule | bad | fix"],
  sendBack: "the body has no declaration",
  line: EARLIER_LINE,
};

describe("ReviewRun with review-delta on gives a re-review the last verdict and only the change since it", () => {
  beforeEach(() => {
    io.view.mockResolvedValue(view(HEAD_A));
    io.deltaOn.mockResolvedValue(true);
  });

  it("names the earlier head, its findings and the send-back reason, and limits new findings to the change since", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    const brief = io.spawn.mock.calls[0]?.[1] ?? "";
    expect(brief).toContain("bbbbbbbb");
    expect(brief).toContain("a.ts:1 | rule | wrong | fix");
    expect(brief).toContain("b.ts:2 | rule | bad | fix");
    expect(brief).toContain("the body has no declaration");
    expect(brief).toMatch(/fixed or still present/);
    expect(brief).toMatch(/only on lines changed since/);
    expect(brief).toContain("aaaaaaaa");
  });

  it("reads the change since the earlier head only in the PR's own files, so main's merged commits stay out", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    expect(io.spawn.mock.calls[0]?.[1]).toContain(
      "git diff bbbbbbbb aaaaaaaa -- $(gh pr diff 42 --name-only)",
    );
  });

  it("asks for still-present findings in the verdict, and keeps the verdict form and the one-line brief", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    const brief = io.spawn.mock.calls[0]?.[1] ?? "";
    expect(brief).toMatch(/still present.*in your verdict/);
    expect(brief).toContain("VERDICT: none");
    expect(brief).toContain("VERDICT: findings");
    expect(brief).toContain("END VERDICT");
    expect(brief.split("\n")).toHaveLength(1);
  });

  it("states a clean earlier verdict and no send-back when it had neither", async () => {
    vi.mocked(earlierReview).mockReturnValue({
      head: "bbbbbbbb",
      findings: [],
      sendBack: undefined,
      line: EARLIER_LINE,
    });
    await new ReviewRun(io).run(42, WHO);
    const brief = io.spawn.mock.calls[0]?.[1] ?? "";
    expect(brief).toMatch(/found no violations/);
    expect(brief).not.toMatch(/sent it back/);
  });

  it("keeps an earlier finding with a line break on one line", async () => {
    vi.mocked(earlierReview).mockReturnValue({
      ...EARLIER,
      sendBack: "two\nlines",
    });
    await new ReviewRun(io).run(42, WHO);
    expect(io.spawn.mock.calls[0]?.[1].split("\n")).toHaveLength(1);
  });
});

describe("ReviewRun labels a delta review and reads its earlier verdict from the view", () => {
  beforeEach(() => {
    io.view.mockResolvedValue(view(HEAD_A));
    io.deltaOn.mockResolvedValue(true);
  });

  it("labels the started event as a delta review of the earlier head", async () => {
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    expect(io.record).toHaveBeenNthCalledWith(
      1,
      42,
      "started:aaaaaaaa:delta:bbbbbbbb",
    );
  });

  it("reads the earlier verdict from the same view the head came from", async () => {
    await new ReviewRun(io).run(42, WHO);
    expect(earlierReview).toHaveBeenCalledWith(view(HEAD_A), undefined);
  });

  it("gives today's brief and label when there is no earlier verdict, or only one on the current head", async () => {
    vi.mocked(earlierReview).mockReturnValue(undefined);
    await new ReviewRun(io).run(42, WHO);
    const brief = io.spawn.mock.calls[0]?.[1] ?? "";
    expect(brief).toBe(reviewerBrief(42, HEAD_A));
    expect(brief).not.toMatch(/re-review/);
    expect(io.record).toHaveBeenNthCalledWith(1, 42, "started:aaaaaaaa");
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
    io.bundleSound.mockResolvedValue(false);
    await new ReviewRun(io).run(42, WHO);
    expect(io.bundleSound).toHaveBeenCalledWith(BUNDLE, EARLIER_FULL);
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

  it("asks for the earlier verdict only among the comments of the listed reviewers", async () => {
    io.reviewers.mockResolvedValue(["reviewer-bot"]);
    vi.mocked(earlierReview).mockReturnValue(EARLIER);
    await new ReviewRun(io).run(42, WHO);
    expect(earlierReview).toHaveBeenCalledWith(expect.anything(), [
      "reviewer-bot",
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

describe("ReviewRun with review-delta off gives today's brief whatever the comments say", () => {
  it("never reads the comments for an earlier verdict, and labels the start as a full review", async () => {
    io.view.mockResolvedValue(view(HEAD_A));
    vi.mocked(earlierReview).mockReturnValue({
      head: "bbbbbbbb",
      findings: ["a.ts:1 | rule | wrong | fix"],
      sendBack: "reason",
      line: undefined,
    });
    await new ReviewRun(io).run(42, WHO);
    expect(io.spawn.mock.calls[0]?.[1]).toBe(reviewerBrief(42, HEAD_A));
    expect(earlierReview).not.toHaveBeenCalled();
    expect(io.record).toHaveBeenNthCalledWith(1, 42, "started:aaaaaaaa");
  });
});
