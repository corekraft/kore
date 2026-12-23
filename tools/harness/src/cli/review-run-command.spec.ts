import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationOn,
  BranchReview,
  lightSkipReason,
  ReviewRun,
  stagedReleaseOn,
  type ReviewPorts,
  type ReviewRunResult,
} from "../judge/index.js";
import { mainRoot, type CommandContext } from "../runtime/index.js";
import { senderFrom, type Sender } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { localFlagOn } from "./pr-open-review.js";
import { reviewRunRun } from "./review-run-command.js";
import { branchReviewPorts, sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  ReviewRun: vi.fn<(ports: ReviewPorts) => unknown>(),
  activationOn:
    vi.fn<(fs: unknown, main: string | undefined) => Promise<boolean>>(),
  stagedReleaseOn:
    vi.fn<(fs: unknown, main: string | undefined) => Promise<boolean>>(),
  lightSkipReason:
    vi.fn<
      (diff: string, flagOn: boolean, pattern: string) => string | undefined
    >(),
}));
vi.mock("../sender/index.js", () => ({
  senderFrom:
    vi.fn<
      (
        env: Readonly<Record<string, string | undefined>>,
        command: string,
      ) => Sender | { error: string }
    >(),
}));
vi.mock("./judge-shared.js", () => ({
  prNumber: vi.fn<(operand: string | undefined, usage: string) => number>(),
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
}));
vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn<() => Promise<string | undefined>>(),
}));
vi.mock("./pr-open-review.js", () => ({
  localFlagOn: vi.fn<(context: CommandContext, flag: string) => boolean>(),
}));
vi.mock("./review-run-io.js", () => ({
  branchReviewPorts: vi.fn(),
  sessionReviewPorts:
    vi.fn<(context: CommandContext) => Promise<ReviewPorts>>(),
}));

const done = (over: Partial<ReviewRunResult> = {}): ReviewRunResult => ({
  pr: 42,
  head: "abc1234d",
  posted: true,
  runs: 1,
  ...over,
});

const SENDER: Sender = { command: "review run" };
const ENV = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" };
let stdout: ReturnType<typeof vi.fn<(text: string) => void>>;
let run: ReturnType<
  typeof vi.fn<(pr: number, sender: Sender) => Promise<ReviewRunResult>>
>;
const contextOf = (json = false): CommandContext =>
  ({
    operand: "42",
    json,
    options: {},
    deps: { stdout, env: ENV },
  }) as unknown as CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  stdout = vi.fn<(text: string) => void>();
  run = vi.fn<(pr: number, sender: Sender) => Promise<ReviewRunResult>>();
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(sessionReviewPorts).mockResolvedValue({} as ReviewPorts);
  vi.mocked(ReviewRun).mockImplementation(function () {
    return { run };
  } as never);
});

it("prints a branch verdict as JSON without using PR ports", async () => {
  const context = contextOf(true);
  delete context.operand;
  context.options = { branch: "HEAD" };
  const result = { head: "a".repeat(40), verdict: "none", findings: [] };
  vi.spyOn(BranchReview.prototype, "run").mockResolvedValue(result);
  expect(await reviewRunRun(context)).toBe(0);
  expect(branchReviewPorts).toHaveBeenCalledWith(
    context,
    "HEAD",
    undefined,
    undefined,
  );
  expect(sessionReviewPorts).not.toHaveBeenCalled();
  expect(stdout).toHaveBeenCalledWith(`${JSON.stringify(result)}\n`);
});

it("reads the light-path flag from the main checkout, not the worktree, and hands the check to the branch ports", async () => {
  const context = contextOf();
  delete context.operand;
  context.options = { worktree: "/wt", pattern: "feature-flagged" };
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.spyOn(BranchReview.prototype, "run").mockResolvedValue({
    head: "a".repeat(40),
    verdict: "none",
    findings: [],
  });
  expect(await reviewRunRun(context)).toBe(0);
  const reader = vi.mocked(localFlagOn).mock.calls[0]?.[0];
  expect(await reader?.deps.root()).toBe("/main");
  expect(localFlagOn).toHaveBeenCalledWith(reader, "light-path");
  const check = vi.mocked(branchReviewPorts).mock.calls[0]?.[3];
  vi.mocked(lightSkipReason).mockReturnValue("the light reason");
  expect(check?.("diff")).toBe("the light reason");
  expect(lightSkipReason).toHaveBeenCalledWith("diff", true, "feature-flagged");
});

it("says why no reviewer started when the light path skips the branch", async () => {
  const context = contextOf();
  delete context.operand;
  context.options = { worktree: "/wt", pattern: "no-behaviour-change" };
  vi.spyOn(BranchReview.prototype, "run").mockResolvedValue({
    head: "a".repeat(40),
    verdict: "skipped",
    findings: [],
    reason: "the light reason",
  });
  expect(await reviewRunRun(context)).toBe(0);
  expect(stdout).toHaveBeenCalledWith(
    `Branch head ${"a".repeat(40)}: no principles-review pane started. the light reason\n`,
  );
});

describe("review run accepts the activation pattern only while the judge-activation flag is on", () => {
  it("reads the judge-activation flag from the main checkout and reviews the branch", async () => {
    const context = contextOf();
    delete context.operand;
    context.options = { branch: "HEAD", pattern: "activation" };
    vi.mocked(mainRoot).mockResolvedValue("/main");
    vi.mocked(activationOn).mockResolvedValue(true);
    vi.spyOn(BranchReview.prototype, "run").mockResolvedValue({
      head: "a".repeat(40),
      verdict: "none",
      findings: [],
    });
    expect(await reviewRunRun(context)).toBe(0);
    expect(activationOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(branchReviewPorts).toHaveBeenCalledOnce();
  });

  it("refuses activation as an unknown pattern while the flag is off, before any port starts", async () => {
    const context = contextOf();
    context.options = { branch: "HEAD", pattern: "activation" };
    vi.mocked(mainRoot).mockResolvedValue("/main");
    vi.mocked(activationOn).mockResolvedValue(false);
    vi.mocked(failed).mockReturnValue(1);
    expect(await reviewRunRun(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining('Unknown safety pattern "activation"'),
      }),
    );
    expect(branchReviewPorts).not.toHaveBeenCalled();
  });
});

it("refuses an unknown safety pattern before any port starts", async () => {
  const context = contextOf();
  context.options = { branch: "HEAD", pattern: "bogus" };
  vi.mocked(failed).mockReturnValue(1);
  expect(await reviewRunRun(context)).toBe(1);
  expect(failed).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      message: expect.stringContaining('Unknown safety pattern "bogus"'),
    }),
  );
  expect(branchReviewPorts).not.toHaveBeenCalled();
});

it("refuses --pattern with a PR before any port starts", async () => {
  const context = contextOf();
  context.options = { pattern: "feature-flagged" };
  vi.mocked(failed).mockReturnValue(1);
  expect(await reviewRunRun(context)).toBe(1);
  expect(failed).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      message: expect.stringContaining("--branch or --worktree"),
    }),
  );
  expect(sessionReviewPorts).not.toHaveBeenCalled();
});

describe("review run reviews the PR and prints what it posted", () => {
  it("builds the run on the real ports and reviews the named PR", async () => {
    run.mockResolvedValue(done());
    expect(await reviewRunRun(contextOf())).toBe(0);
    expect(run).toHaveBeenCalledExactlyOnceWith(42, SENDER);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: principles-review verdict posted for head abc1234d\n",
    );
  });

  it("says nothing was posted when the identical verdict was already on the head", async () => {
    run.mockResolvedValue(done({ posted: false }));
    await reviewRunRun(contextOf());
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: the verdict for head abc1234d was already posted; nothing posted\n",
    );
  });

  it("mentions the extra reviews a moved head cost", async () => {
    run.mockResolvedValue(done({ runs: 2 }));
    await reviewRunRun(contextOf());
    expect(stdout.mock.calls[0]?.[0]).toContain("after 2 reviews");
  });

  it("prints the result as one JSON object with --json", async () => {
    run.mockResolvedValue(done());
    await reviewRunRun(contextOf(true));
    expect(stdout).toHaveBeenCalledWith(`${JSON.stringify(done())}\n`);
  });

  it("reports a failed review through the shared failure path and exits with its code", async () => {
    const error = new Error("no verdict");
    run.mockRejectedValue(error);
    vi.mocked(failed).mockReturnValue(1);
    expect(await reviewRunRun(contextOf())).toBe(1);
    expect(failed).toHaveBeenCalledWith(expect.anything(), error);
    expect(stdout).not.toHaveBeenCalled();
  });

  it("names the sender from the caller's environment as review run", async () => {
    run.mockResolvedValue(done());
    await reviewRunRun(contextOf());
    expect(senderFrom).toHaveBeenCalledExactlyOnceWith(ENV, "review run");
  });

  it("refuses a sender the environment cannot name before it starts any pane", async () => {
    const refusal = "KORE_ROLE is set but KORE_AGENT is not.";
    vi.mocked(senderFrom).mockReturnValue({ error: refusal });
    vi.mocked(failed).mockReturnValue(1);
    expect(await reviewRunRun(contextOf())).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: refusal }),
    );
    expect(sessionReviewPorts).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("reaches no port when the PR number is refused", async () => {
    const error = new Error("bad pr");
    vi.mocked(prNumber).mockImplementation(() => {
      throw error;
    });
    vi.mocked(failed).mockReturnValue(1);
    expect(await reviewRunRun(contextOf())).toBe(1);
    expect(sessionReviewPorts).not.toHaveBeenCalled();
  });
});

describe("review run accepts the staged-release pattern only while the judge-staged-release flag is on", () => {
  it("reads the judge-staged-release flag from the main checkout and reviews the branch", async () => {
    const context = contextOf();
    delete context.operand;
    context.options = { branch: "HEAD", pattern: "staged-release" };
    vi.mocked(mainRoot).mockResolvedValue("/main");
    vi.mocked(stagedReleaseOn).mockResolvedValue(true);
    vi.spyOn(BranchReview.prototype, "run").mockResolvedValue({
      head: "a".repeat(40),
      verdict: "none",
      findings: [],
    });
    expect(await reviewRunRun(context)).toBe(0);
    expect(stagedReleaseOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(branchReviewPorts).toHaveBeenCalledOnce();
  });

  it("refuses staged-release while the flag is off, and names the flag, before any port starts", async () => {
    const context = contextOf();
    context.options = { branch: "HEAD", pattern: "staged-release" };
    vi.mocked(mainRoot).mockResolvedValue("/main");
    vi.mocked(stagedReleaseOn).mockResolvedValue(false);
    vi.mocked(failed).mockReturnValue(1);
    expect(await reviewRunRun(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining(
          'Safety pattern "staged-release" is off: the judge-staged-release flag is off',
        ),
      }),
    );
    expect(branchReviewPorts).not.toHaveBeenCalled();
  });
});
