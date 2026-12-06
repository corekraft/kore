import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_REVIEW_RUNS,
  ReviewRun,
  type ReviewPorts,
  type ReviewRunResult,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { senderFrom, type Sender } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { targetOf } from "./judge-target.js";
import { reviewRunRun } from "./review-run-command.js";
import { branchReviewPorts, sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  ReviewRun:
    vi.fn<(ports: ReviewPorts, maxRuns: number, app?: string) => unknown>(),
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
vi.mock("./judge-target.js", () => ({
  targetOf:
    vi.fn<
      (
        context: CommandContext,
      ) => Promise<{ repo: string; mode: "app" | "platform" }>
    >(),
}));
vi.mock("./review-run-io.js", () => ({
  branchReviewPorts: vi.fn(),
  sessionReviewPorts:
    vi.fn<
      (
        context: CommandContext,
        mode?: "app" | "platform",
      ) => Promise<ReviewPorts>
    >(),
}));

const APP = "corekraft/undercurrent";
const ORIGIN = "corekraft/kore";
const SENDER: Sender = { command: "review run" };
const done = (over: Partial<ReviewRunResult> = {}): ReviewRunResult => ({
  pr: 5,
  head: "abc1234d",
  posted: true,
  runs: 1,
  ...over,
});

let run: ReturnType<
  typeof vi.fn<(pr: number, sender: Sender) => Promise<ReviewRunResult>>
>;
const contextWith = (
  options: Record<string, string | boolean>,
): CommandContext =>
  ({
    operand: "5",
    json: false,
    options,
    deps: { stdout: vi.fn(), env: {} },
  }) as unknown as CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<(pr: number, sender: Sender) => Promise<ReviewRunResult>>();
  run.mockResolvedValue(done());
  vi.mocked(senderFrom).mockReturnValue(SENDER);
  vi.mocked(prNumber).mockReturnValue(5);
  vi.mocked(sessionReviewPorts).mockResolvedValue({} as ReviewPorts);
  vi.mocked(ReviewRun).mockImplementation(function () {
    return { run };
  } as never);
});

describe("review run --repo runs an app pull request against its own repository", () => {
  it("passes the app target to the ports and the app repository to the run", async () => {
    vi.mocked(targetOf).mockResolvedValue({
      repo: APP,
      mode: "app",
      origin: ORIGIN,
    });
    const context = contextWith({ repo: APP });
    expect(await reviewRunRun(context)).toBe(0);
    expect(targetOf).toHaveBeenCalledExactlyOnceWith(context);
    expect(sessionReviewPorts).toHaveBeenCalledWith(context, "app");
    expect(ReviewRun).toHaveBeenCalledWith(
      expect.anything(),
      MAX_REVIEW_RUNS,
      APP,
    );
    expect(run).toHaveBeenCalledExactlyOnceWith(5, SENDER);
  });

  it("keeps the platform run unchanged when the flag names the origin repository", async () => {
    vi.mocked(targetOf).mockResolvedValue({
      repo: ORIGIN,
      mode: "platform",
      origin: ORIGIN,
    });
    expect(await reviewRunRun(contextWith({ repo: ORIGIN }))).toBe(0);
    expect(sessionReviewPorts).toHaveBeenCalledWith(
      expect.anything(),
      "platform",
    );
    expect(vi.mocked(ReviewRun).mock.calls[0]?.[2]).toBeUndefined();
  });

  it("reads no target without the flag, so the platform run is unchanged", async () => {
    expect(await reviewRunRun(contextWith({}))).toBe(0);
    expect(targetOf).not.toHaveBeenCalled();
    expect(vi.mocked(ReviewRun).mock.calls[0]?.[2]).toBeUndefined();
  });

  it("refuses --repo with --branch before any port is built", async () => {
    vi.mocked(failed).mockReturnValue(2);
    const context = {
      operand: undefined,
      json: false,
      options: { branch: "HEAD", repo: APP },
      deps: { stdout: vi.fn(), env: {} },
    } as unknown as CommandContext;
    expect(await reviewRunRun(context)).toBe(2);
    expect(branchReviewPorts).not.toHaveBeenCalled();
    expect(sessionReviewPorts).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining("harness review run"),
      }),
    );
  });
});
