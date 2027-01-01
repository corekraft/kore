import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findingsFrom,
  JudgeError,
  postReview,
  ruleLabels,
  type ReviewPosted,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { senderFrom, type Sender } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { targetOf } from "./judge-target.js";
import { reviewCommands, reviewPostRun } from "./review-commands.js";
import type { ReviewIo } from "./review-gh.js";

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./review-run-command.js", () => ({ reviewRunRun: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  findingsFrom: vi.fn<(stdin: string, none: boolean) => string[]>(),
  ruleLabels: vi.fn<(findings: readonly string[]) => string[]>(),
  postReview: vi.fn<(...args: unknown[]) => Promise<ReviewPosted>>(),
  requirePresentHead: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  senderFrom: vi.fn<(...args: unknown[]) => Sender>(),
}));
vi.mock("./judge-shared.js", () => ({
  prNumber: vi.fn<(operand: string | undefined, usage: string) => number>(),
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
}));
vi.mock("./judge-target.js", () => ({
  targetOf:
    vi.fn<
      (
        context: CommandContext,
      ) => Promise<{ repo: string; mode: "app" | "platform" }>
    >(),
}));

const APP = "corekraft/undercurrent";
const KORE = "corekraft/kore";
const URL = "https://github.com/corekraft/undercurrent/pull/5#issuecomment-7";
const FULL_HEAD = `abcdef1${"0".repeat(33)}`;
const HEAD = FULL_HEAD.slice(0, 7);

const posted = (over: Partial<ReviewPosted> = {}): ReviewPosted => ({
  pr: 5,
  head: HEAD,
  verdict: "No violations.",
  count: 0,
  body: `sender: the main session (review post)\nprinciples-review: No violations. (head ${HEAD})`,
  posted: true,
  url: URL,
  ...over,
});

function fixture(options: Record<string, string | boolean>) {
  const stdout = vi.fn<(text: string) => void>();
  const record =
    vi.fn<
      (
        pr: number,
        head: string,
        count: number,
        rules: readonly string[],
      ) => Promise<void>
    >();
  const io = {
    view: vi.fn().mockResolvedValue({ headSha: FULL_HEAD }),
    identity: () => Promise.resolve({}),
    reviewers: () => Promise.resolve(undefined),
    comment: vi.fn<(pr: number, body: string) => Promise<string>>(),
    record,
  };
  const context = {
    operand: "5",
    json: options["json"] === true,
    options: { head: FULL_HEAD, ...options },
    deps: {
      stdin: () => Promise.resolve(""),
      stdout,
      env: {},
    },
  } as unknown as CommandContext;
  const load = vi.fn(() => Promise.resolve(io as ReviewIo));
  return { context, io, load, stdout, record };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prNumber).mockReturnValue(5);
  vi.mocked(senderFrom).mockReturnValue({ command: "review post" });
  vi.mocked(findingsFrom).mockReturnValue([]);
  vi.mocked(ruleLabels).mockReturnValue([]);
  vi.mocked(postReview).mockResolvedValue(posted());
});

describe("harness review post --repo reads the target only when the flag is given", () => {
  it("names the target from the context when --repo is given", async () => {
    vi.mocked(targetOf).mockResolvedValue({
      repo: APP,
      mode: "app",
      origin: "corekraft/kore",
    });
    const f = fixture({ repo: APP, none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(targetOf).toHaveBeenCalledExactlyOnceWith(f.context);
  });

  it("reads no target without the flag, so the kore origin path is unchanged", async () => {
    const f = fixture({ none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(targetOf).not.toHaveBeenCalled();
  });
});

describe("harness review post --repo posts to an app pull request's own repository", () => {
  beforeEach(() => {
    vi.mocked(targetOf).mockResolvedValue({
      repo: APP,
      mode: "app",
      origin: "corekraft/kore",
    });
  });

  it("writes no ledger event for an app repository", async () => {
    const f = fixture({ repo: APP, none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(f.io.record).not.toHaveBeenCalled();
  });

  it("prints the verdict, then one head line naming the head and the repository", async () => {
    const f = fixture({ repo: APP, none: true });
    await reviewPostRun(f.context, f.load);
    expect(f.stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\nhead ${HEAD} of ${APP}\n`,
    );
  });

  it("prints the dry-run comment, then the head line, and posts nothing", async () => {
    const { url: _url, ...unposted } = posted({ posted: false });
    vi.mocked(postReview).mockResolvedValue(unposted);
    const f = fixture({ repo: APP, none: true, "dry-run": true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(vi.mocked(postReview).mock.calls[0]?.[0]).toMatchObject({
      dryRun: true,
    });
    expect(f.io.record).not.toHaveBeenCalled();
    const [text] = f.stdout.mock.calls[0] ?? [""];
    expect(text.endsWith(`(head ${HEAD})\nhead ${HEAD} of ${APP}\n`)).toBe(
      true,
    );
  });

  it("keeps --json as one JSON object, with no head line after it", async () => {
    const f = fixture({ repo: APP, none: true, json: true });
    await reviewPostRun(f.context, f.load);
    const [text] = f.stdout.mock.calls[0] ?? [""];
    expect(JSON.parse(text)).toMatchObject({ pr: 5, head: HEAD, posted: true });
    expect(text).not.toContain(`head ${HEAD} of`);
  });
});

describe("harness review post without --repo, or with the kore origin named, is a platform post", () => {
  it("records the posted verdict as before and prints no head line", async () => {
    const f = fixture({ none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(f.io.record).toHaveBeenCalledExactlyOnceWith(5, HEAD, 0, []);
    expect(f.stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\n`,
    );
  });

  it("records the verdict and prints the head line when --repo names the kore origin", async () => {
    vi.mocked(targetOf).mockResolvedValue({
      repo: KORE,
      mode: "platform",
      origin: "corekraft/kore",
    });
    const f = fixture({ repo: KORE, none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(0);
    expect(f.io.record).toHaveBeenCalledExactlyOnceWith(5, HEAD, 0, []);
    expect(f.stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\nhead ${HEAD} of ${KORE}\n`,
    );
  });
});

describe("harness review post help lists the --repo flag", () => {
  it("declares the flag as a string option and describes it in the help", () => {
    const post = reviewCommands["post"];
    expect(post?.options).toHaveProperty("repo", "string");
    expect(post?.help.flags).toHaveProperty("repo");
    expect(post?.help.flags["repo"]).toContain("owner/name");
  });
});

describe("harness review post refuses an unreadable target through the failure reporter", () => {
  it("hands a target error to failed and loads no port", async () => {
    const refusal = new JudgeError("bad repository");
    vi.mocked(targetOf).mockRejectedValue(refusal);
    vi.mocked(failed).mockReturnValue(1);
    const f = fixture({ repo: "not-a-repo", none: true });
    expect(await reviewPostRun(f.context, f.load)).toBe(1);
    expect(f.load).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(f.context, refusal);
  });
});
