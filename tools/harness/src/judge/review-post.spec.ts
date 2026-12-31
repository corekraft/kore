import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrComment, PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { postReview, type ReviewRequest } from "./review-post.js";
import { reviewBody, verdictText } from "./review-verdict.js";
import { formatSender, withoutSender, type Sender } from "../sender/index.js";

vi.mock("./review-verdict.js", () => ({
  VERDICT_HEAD_LENGTH: 8,
  reviewBody: vi.fn<(headSha: string, findings: readonly string[]) => string>(),
  verdictText: vi.fn<(count: number) => string>(),
}));
vi.mock("../sender/index.js", () => ({
  formatSender: vi.fn<(sender: Sender) => string>(),
  withoutSender: vi.fn<(body: string) => string>(),
}));

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OLD_HEAD = "0000000000000000000000000000000000000000";
const URL = "https://github.com/corekraft/kore/pull/42#issuecomment-1";
const BODY = "BODY for the head";
const SENDER = "sender: writer fix-x (review post)";
const SENT = `${SENDER}\n${BODY}`;
const WHO: Sender = {
  command: "review post",
  session: { role: "writer", name: "fix-x" },
};

const view = (comments: PrComment[] = []): PrView => ({
  baseSha: "",
  body: "",
  comments,
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const comment = (body: string): PrComment => ({
  body,
  author: "reviewer-bot",
  createdAt: "2026-11-14T10:00:00Z",
});

const request = (findings: string[] = [], dryRun = false): ReviewRequest => ({
  pr: 42,
  head: HEAD,
  findings,
  dryRun,
  sender: WHO,
});

function formatter(words: string) {
  vi.mocked(reviewBody).mockReturnValue(BODY);
  vi.mocked(verdictText).mockReturnValue(words);
}

beforeEach(() => {
  vi.mocked(formatSender).mockReturnValue(SENDER);
  vi.mocked(withoutSender).mockImplementation((body) => body);
});

describe("postReview posts only the head the reviewer read", () => {
  it("writes the named head in the verdict and posts it when it equals the present head", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview({ ...request(), head: HEAD }, view(), post);
    expect(reviewBody).toHaveBeenCalledWith(HEAD, []);
    expect(done.head).toBe(HEAD.slice(0, 8));
    expect(post).toHaveBeenCalledExactlyOnceWith(SENT);
  });

  it("refuses a moved head, posts nothing, and names both heads and the next step", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    await expect(
      postReview({ ...request(), head: OLD_HEAD }, view(), post),
    ).rejects.toThrow(JudgeError);
    await expect(
      postReview({ ...request(), head: OLD_HEAD }, view(), post),
    ).rejects.toThrow(
      `PR #42's present head is ${HEAD}, not the named head ${OLD_HEAD} that the reviewer read. Nothing was posted. Review the new head ${HEAD} first. Then post that verdict with the head of that review.`,
    );
    expect(post).not.toHaveBeenCalled();
  });
});

describe("postReview posts the formatted verdict once per head", () => {
  it("formats the verdict for the head and posts it, returning the comment URL", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview(request(), view(), post);
    expect(reviewBody).toHaveBeenCalledWith(HEAD, []);
    expect(post).toHaveBeenCalledExactlyOnceWith(SENT);
    expect(done).toEqual({
      pr: 42,
      head: "abc1234d",
      verdict: "No violations.",
      count: 0,
      body: SENT,
      posted: true,
      url: URL,
    });
  });

  it("starts the posted verdict with the sender line for the request's sender", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    await postReview(request(), view(), post);
    expect(formatSender).toHaveBeenCalledWith(WHO);
    expect(post.mock.calls[0]?.[0].split("\n")[0]).toBe(SENDER);
  });

  it("reports the count of findings as the verdict's words", async () => {
    formatter("2 violations");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview(request(["one", "two"]), view(), post);
    expect(verdictText).toHaveBeenCalledWith(2);
    expect(done.verdict).toBe("2 violations");
    expect(done.count).toBe(2);
  });
});

const REVIEWER = "app/kore-reviewer";
const bot = (body: string): PrComment => ({
  body,
  author: "kore-reviewer[bot]",
  type: "Bot",
  appSlug: "kore-reviewer",
  createdAt: "2026-11-14T10:00:00Z",
});
const owner = (body: string): PrComment => ({
  body,
  author: "junners",
  type: "User",
  createdAt: "2026-11-14T10:00:00Z",
});

describe("postReview counts only the named Reviewer's verdict as already posted", () => {
  it("posts again when the same verdict is on the head only from the owner account", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview(
      { ...request(), reviewers: [REVIEWER] },
      view([owner(BODY)]),
      post,
    );
    expect(post).toHaveBeenCalledExactlyOnceWith(SENT);
    expect(done.posted).toBe(true);
  });

  it("posts nothing when the named Reviewer already posted the same verdict on the head", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(
      { ...request(), reviewers: [REVIEWER] },
      view([owner(BODY), bot(BODY)]),
      post,
    );
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
  });

  it("counts a verdict from any account when no Reviewer is named", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(request(), view([owner(BODY)]), post);
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
  });
});

const LINE = "review-run: worktree fix-x at HEAD, bundle BUNDLE";
const OTHER_LINE = "review-run: worktree main-copy at HEAD, bundle BUNDLE";

describe("postReview puts the review-run line after the verdict, so a later run can tell which worktree and bundle made it", () => {
  it("posts the verdict, then the review-run line the request carries", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    await postReview({ ...request(), runLine: LINE }, view(), post);
    expect(post).toHaveBeenCalledExactlyOnceWith(`${SENT}\n${LINE}`);
  });

  it("posts again when the same verdict is on the head from another worktree's line", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview(
      { ...request(), runLine: LINE },
      view([comment(`${BODY}\n${OTHER_LINE}`)]),
      post,
    );
    expect(post).toHaveBeenCalledOnce();
    expect(done.posted).toBe(true);
  });

  it("posts nothing when the same verdict and the same line are already on the head", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(
      { ...request(), runLine: LINE },
      view([comment(`${BODY}\n${LINE}`)]),
      post,
    );
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
  });

  it("posts nothing when a post with no run line finds the same verdict on the head with its line, so a review post cannot repeat a review run", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(
      request(),
      view([comment(`${BODY}\n${LINE}`)]),
      post,
    );
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
  });
});

describe("postReview does not post the same verdict twice on a head", () => {
  it("posts nothing when a comment on this head already carries the same body", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(
      request(),
      view([comment(` ${BODY}\n`)]),
      post,
    );
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
    expect(done.url).toBeUndefined();
  });

  it("posts nothing when the same verdict is already on the head behind a sender line", async () => {
    formatter("No violations.");
    vi.mocked(withoutSender).mockImplementation((body) =>
      body.startsWith(`${SENDER}\n`) ? body.slice(SENDER.length + 1) : body,
    );
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(request(), view([comment(SENT)]), post);
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
  });

  it("posts again when the comments on the PR carry a different body", async () => {
    formatter("No violations.");
    const post = vi.fn<(body: string) => Promise<string>>();
    post.mockResolvedValue(URL);
    const done = await postReview(
      request(),
      view([comment("principles-review: 3 violations (head 00000000)")]),
      post,
    );
    expect(post).toHaveBeenCalledOnce();
    expect(done.posted).toBe(true);
  });

  it("returns the sent body and makes no comment call on a dry run", async () => {
    formatter("1 violations");
    const post = vi.fn<(body: string) => Promise<string>>();
    const done = await postReview(request(["one"], true), view(), post);
    expect(post).not.toHaveBeenCalled();
    expect(done.posted).toBe(false);
    expect(done.body).toBe(SENT);
    expect(done.url).toBeUndefined();
  });
});
