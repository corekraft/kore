import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findingsFrom,
  postReview,
  type PrView,
  type ReviewPosted,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { senderFrom, type Sender } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { reviewCommands, reviewPostRun } from "./review-commands.js";
import type { ReviewIo } from "./review-gh.js";

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./review-run-command.js", () => ({ reviewRunRun: vi.fn() }));
vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  findingsFrom: vi.fn<(stdin: string, none: boolean) => string[]>(),
  ruleLabels: vi.fn<(findings: readonly string[]) => string[]>(),
  postReview: vi.fn<
    (
      request: {
        pr: number;
        head?: string;
        findings: readonly string[];
        dryRun: boolean;
        sender: Sender;
      },
      view: PrView,
      comment: (body: string) => Promise<string>,
    ) => Promise<ReviewPosted>
  >(),
}));
vi.mock("../sender/index.js", () => ({
  senderFrom: vi.fn<() => Sender>(),
}));
vi.mock("./judge-shared.js", () => ({
  prNumber: vi.fn<(operand: string | undefined, usage: string) => number>(),
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  repoOf: vi.fn(),
}));

const SENDER: Sender = { command: "review post" };
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const MOVED = "1111111111111111111111111111111111111111";
const URL = "https://github.com/corekraft/kore/pull/42#issuecomment-1";
const VIEW = { headSha: HEAD } as unknown as PrView;

const posted = (): ReviewPosted => ({
  pr: 42,
  head: "abc1234d",
  verdict: "No violations.",
  count: 0,
  body: "principles-review: No violations. (head abc1234d)",
  posted: true,
  url: URL,
});

function fixture(
  options: Record<string, string | boolean | undefined>,
  stdin = "",
) {
  const io = {
    view: vi.fn<(pr: number) => Promise<PrView>>(),
    reviewers: vi.fn(() => Promise.resolve(undefined)),
    comment: vi.fn<(pr: number, body: string) => Promise<string>>(),
    record: vi.fn<() => Promise<void>>(),
  };
  io.view.mockResolvedValue(VIEW);
  const context = {
    operand: "42",
    options: { head: HEAD, none: true, ...options },
    json: false,
    deps: {
      stdin: () => Promise.resolve(stdin),
      stdout: vi.fn(),
      stderr: vi.fn(),
      env: { KORE_ROLE: "writer", KORE_AGENT: "fix-x" },
    },
  } as unknown as CommandContext;
  const load = vi.fn(() => Promise.resolve(io as unknown as ReviewIo));
  return { context, io, load };
}

beforeEach(() => {
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(findingsFrom).mockReturnValue([]);
  vi.mocked(postReview).mockResolvedValue(posted());
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(failed).mockReturnValue(1);
});

describe("harness review post takes the head the reviewer read", () => {
  it("reads the present head once, directly before the post, after listing the reviewers", async () => {
    const f = fixture({});
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(f.io.view).toHaveBeenCalledTimes(1);
    expect(f.io.view).toHaveBeenCalledWith(42);
    const reviewers = f.io.reviewers.mock.invocationCallOrder[0] ?? 0;
    const read = f.io.view.mock.invocationCallOrder[0] ?? 0;
    const post = vi.mocked(postReview).mock.invocationCallOrder[0] ?? 0;
    expect(reviewers).toBeLessThan(read);
    expect(read).toBeLessThan(post);
  });
});

describe("harness review post refuses a head that is not the present head", () => {
  it("refuses a moved head, posts nothing, and names both heads and the next step", async () => {
    const f = fixture({ head: MOVED });
    expect(await reviewPostRun(f.context, f.load)).toBe(1);
    expect(postReview).not.toHaveBeenCalled();
    expect(f.io.comment).not.toHaveBeenCalled();
    expect(f.io.record).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        message: `PR #42's present head is ${HEAD}, not the named head ${MOVED} that the reviewer read. Nothing was posted. Review the new head ${HEAD} first. Then post that verdict with the head of that review.`,
      }),
    );
  });

  it("refuses when the head moved before the read, posting nothing", async () => {
    const f = fixture({});
    f.io.view.mockResolvedValue({ headSha: MOVED } as unknown as PrView);
    expect(await reviewPostRun(f.context, f.load)).toBe(1);
    expect(f.io.view).toHaveBeenCalledTimes(1);
    expect(postReview).not.toHaveBeenCalled();
    expect(f.io.comment).not.toHaveBeenCalled();
    expect(f.io.record).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        message: `PR #42's present head is ${MOVED}, not the named head ${HEAD} that the reviewer read. Nothing was posted. Review the new head ${MOVED} first. Then post that verdict with the head of that review.`,
      }),
    );
  });
});

describe("harness review post refuses a missing or malformed head flag", () => {
  it("refuses without --head and names the 40 hex head the reviewer read as the next step", async () => {
    const f = fixture({ head: undefined });
    expect(await reviewPostRun(f.context, f.load)).toBe(1);
    expect(f.load).not.toHaveBeenCalled();
    expect(findingsFrom).not.toHaveBeenCalled();
    expect(postReview).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        message:
          "No --head flag. Give the 40 hex head that the reviewer read: rerun `harness review post 42 --head <40 hex>`.",
      }),
    );
  });

  it("refuses a --head that is not 40 hex and names the head the reviewer read as the next step", async () => {
    const f = fixture({ head: "abc1234" });
    expect(await reviewPostRun(f.context, f.load)).toBe(1);
    expect(f.load).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        message:
          '--head must be 40 hex characters, not "abc1234". Give the 40 hex head that the reviewer read: rerun `harness review post 42 --head <40 hex>`.',
      }),
    );
  });
});

describe("harness review post help names --head", () => {
  it("declares --head as a string option and describes it in the help", () => {
    const post = reviewCommands["post"];
    expect(post?.options).toHaveProperty("head", "string");
    expect(post?.help.flags).toHaveProperty("head");
    expect(post?.help.flags["head"]).toContain("40 hex");
  });
});
