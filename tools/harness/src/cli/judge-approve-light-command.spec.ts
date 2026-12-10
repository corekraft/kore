import { describe, expect, it, vi, type Mock } from "vitest";
import { approveCommands } from "./judge-approve-command.js";
import {
  contextOf,
  JUDGE_ENV,
  OK,
  REPO,
  reportOf,
} from "./judge-command-support.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";

vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  readTrail: vi.fn(() => ({ approvals: [], sendBacks: [] })),
  hasJudgeApproval: vi.fn(() => false),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";

const CALLER_VIEW = JSON.stringify({
  author: { login: "app/kore-writer" },
  headRefOid: "abc1234",
  reviews: [],
  comments: [],
});

function setup(model: string | undefined, light: boolean) {
  const env = {
    ...JUDGE_ENV,
    ...(model === undefined ? {} : { KORE_MODEL: model }),
  };
  const { run: untyped, ...made } = contextOf("42", {}, false, { env });
  const run = untyped as Mock;
  run.mockImplementation((_cmd: string, args: string[]) => {
    if (args[0] === "api") {
      return Promise.resolve({ ...OK, stdout: "kore-judge\n" });
    }
    if (args[0] === "pr" && args[1] === "view") {
      return Promise.resolve({ ...OK, stdout: CALLER_VIEW });
    }
    return Promise.resolve(OK);
  });
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ light }));
  return { ...made, run };
}

const approvals = (run: Mock) =>
  run.mock.calls.filter((call) => call[1][1] === "review");

describe("harness judge approve refuses a light pull request from a judge that is not on Sonnet", () => {
  it("refuses a light pull request from a judge on Haiku, names the Sonnet spawn, and posts no approval", async () => {
    const { context, run } = setup(HAIKU, true);

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(record).toHaveBeenCalled();
    expect(approvals(run)).toEqual([]);
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining(
          `this pane runs on ${HAIKU} (KORE_MODEL). Spawn the judge on Sonnet with \`harness session spawn --role judge --name <name> --model ${SONNET}`,
        ),
      }),
    );
  });

  it("lets a light pull request through from a judge on Sonnet", async () => {
    const { context, run } = setup(SONNET, true);

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(approvals(run)).toHaveLength(1);
    expect(failed).not.toHaveBeenCalled();
  });

  it("lets a full pull request through from a judge on Haiku", async () => {
    const { context, run } = setup(HAIKU, false);

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(approvals(run)).toHaveLength(1);
  });
});
