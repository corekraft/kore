import { describe, expect, it, vi } from "vitest";
import {
  checkedPrecheck,
  failed,
  prNumber,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { approveCommands } from "./judge-approve-command.js";
import { contextOf, OK, REPO, reportOf } from "./judge-command-support.js";

vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

const JUDGE_SIGNED = "sender: judge kore-judge (judge approve)";
const SENT_BACK = "sender: judge kore-judge (judge send-back)";
const EARLY = "2026-01-02T03:00:00Z";
const LATER = "2026-01-02T04:00:00Z";

const approval = (at: string) => ({
  author: { login: "kore-judge" },
  state: "APPROVED",
  body: JUDGE_SIGNED,
  commit: { oid: "abc1234" },
  submittedAt: at,
});

const sentBack = (at: string) => ({
  author: { login: "kore-judge" },
  body: `${SENT_BACK}\nSent back by the judge: the diff is empty\n\nhead abc1234`,
  createdAt: at,
});

const view = (reviews: unknown[], comments: unknown[] = []): string =>
  JSON.stringify({
    author: { login: "app/kore-writer" },
    headRefOid: "abc1234",
    reviews,
    comments,
  });

function setup(stdout: string, caller = "kore-judge") {
  const { run, ...made } = contextOf("42");
  run.mockImplementation(async (_cmd: string, args: string[]) => {
    if (args[0] === "api") {
      return { ...OK, stdout: `${caller}\n` };
    }
    if (args[0] === "pr" && args[1] === "view") {
      return { ...OK, stdout };
    }
    return OK;
  });
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  return { ...made, run };
}

const reviewCalls = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.filter((c) => c[1][1] === "review");

describe("harness judge approve: an earlier approval of this head", () => {
  it("matches an App caller's [bot] login to its own earlier approval, so it posts nothing twice", async () => {
    const { context, run, stdout } = setup(
      view([approval(EARLY)]),
      "kore-judge[bot]",
    );

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toEqual([]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: already approved at abc1234\n",
    );
  });

  it("posts a new approval when the judge sent the head back after approving it", async () => {
    const { context, run, stdout } = setup(
      view([approval(EARLY)], [sentBack(LATER)]),
    );

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toHaveLength(1);
    expect(stdout).toHaveBeenCalledWith("PR #42: approved at abc1234\n");
  });

  it("posts nothing again when the judge approved the head after its send-back", async () => {
    const { context, run, stdout } = setup(
      view([approval(LATER)], [sentBack(EARLY)]),
    );

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toEqual([]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: already approved at abc1234\n",
    );
  });
});

describe("harness judge approve: an unreadable verdict list", () => {
  it("posts nothing when gh prints reviews and comments that cannot be read", async () => {
    const { context, run } = setup(JSON.stringify({ reviews: [] }));

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining("unreadable"),
      }),
    );
  });
});
