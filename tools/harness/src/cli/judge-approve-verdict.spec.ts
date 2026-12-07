import { describe, expect, it, vi } from "vitest";
import {
  hasJudgeApproval,
  JudgeError,
  readTrail,
  sendBackStanding,
} from "../judge/index.js";
import { ownerLoginFor } from "./judge-owner.js";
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
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(() => ({ body: "SIGNED" })),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasJudgeApproval: vi.fn(),
  readTrail: vi.fn(),
  sendBackStanding: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));

const TRAIL = { approvals: [], sendBacks: [] };
const VIEW = JSON.stringify({
  author: { login: "app/kore-writer" },
  headRefOid: "abc1234",
});

function setup(caller = "kore-judge") {
  const { run, ...made } = contextOf("42");
  run.mockImplementation(async (_cmd: string, args: string[]) => {
    if (args[0] === "api") {
      return { ...OK, stdout: `${caller}\n` };
    }
    if (args[0] === "pr" && args[1] === "view") {
      return { ...OK, stdout: VIEW };
    }
    return OK;
  });
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  vi.mocked(readTrail).mockReturnValue(TRAIL);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  return { ...made, run };
}

const reviewCalls = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.filter((c) => c[1][1] === "review");

describe("harness judge approve: the judge's own approval of this head", () => {
  it("posts nothing again when the judge's approval of this head stands", async () => {
    vi.mocked(hasJudgeApproval).mockReturnValue(true);
    const { context, run, stdout } = setup();

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toEqual([]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: already approved at abc1234\n",
    );
  });

  it("posts a new approval when no judge approval of this head stands", async () => {
    vi.mocked(hasJudgeApproval).mockReturnValue(false);
    const { context, run, stdout } = setup();

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toHaveLength(1);
    expect(stdout).toHaveBeenCalledWith("PR #42: approved at abc1234\n");
  });

  it("asks for the caller's approval under its login with the App's [bot] suffix removed", async () => {
    vi.mocked(hasJudgeApproval).mockReturnValue(false);
    const { context } = setup("kore-judge[bot]");

    await approveCommands.approve?.run(context);
    expect(hasJudgeApproval).toHaveBeenCalledWith(
      TRAIL,
      "abc1234",
      "kore-judge",
    );
  });
});

describe("harness judge approve: a judge send-back that stands", () => {
  it("refuses to approve the head again, posts nothing, and says the judge must judge the head again", async () => {
    const { context, run } = setup();
    vi.mocked(hasJudgeApproval).mockReturnValue(false);
    vi.mocked(sendBackStanding).mockReturnValue({
      head: "abc1234",
      reason: "the diff is empty",
      login: "kore-judge",
      at: "2026-01-02T04:00:00Z",
    });

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining("the judge must judge the head again"),
      }),
    );
  });

  it("reads the verdicts under the owner's login", async () => {
    vi.mocked(hasJudgeApproval).mockReturnValue(false);
    const { context } = setup();

    await approveCommands.approve?.run(context);
    expect(readTrail).toHaveBeenCalledWith(expect.any(String), 42, "junners");
    expect(ownerLoginFor).toHaveBeenCalledWith(context, REPO);
  });
});

describe("harness judge approve: an unreadable verdict list", () => {
  it("posts nothing when the verdicts cannot be read, and names the unreadable list", async () => {
    const { context, run } = setup();
    vi.mocked(readTrail).mockImplementation(() => {
      throw new JudgeError(
        "gh returned unreadable reviews or comments for PR #42",
      );
    });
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
