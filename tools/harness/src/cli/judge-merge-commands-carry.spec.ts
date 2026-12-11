import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalFor, type Trail } from "../judge/index.js";
import { failed, prNumber, checkedPrecheck } from "./judge-shared.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";
import {
  contextOf,
  NOT_BEHIND_MAIN,
  reportOf,
} from "./judge-command-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(
    () => "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  ),
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn(async () => false) }));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(),
  carryLines: vi.fn(),
  carryJson: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(async () => "corekraft/kore"),
  reviewersOf: vi.fn(async () => []),
}));

const CURRENT = "abc1234";
const APPROVED_TRAIL: Trail = {
  approvals: [
    {
      kind: "judge",
      login: "kore-judge",
      commit: CURRENT,
      at: "2026-01-02T03:00:00Z",
    },
  ],
  sendBacks: [],
};
const CARRY = { from: "0123456789", to: CURRENT, outcome: "carried" as const };
const CARRIED_APPROVAL = {
  kind: "judge" as const,
  login: "kore-judge",
  commit: CURRENT,
  at: "2026-01-02T03:00:00Z",
  carriedFrom: "0123456789",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ head: CURRENT }));
  vi.mocked(trailFor).mockResolvedValue(APPROVED_TRAIL);
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: CURRENT,
    at: "2026-01-02T03:00:00Z",
  });
  vi.mocked(carryLines).mockReturnValue("CARRY LINES\n");
  vi.mocked(carryJson).mockImplementation((carries) => ({ carries }));
});

describe("harness judge merge: the carries of the verdict it reads", () => {
  it("reads the verdict trail for the head the precheck verified", async () => {
    const { context } = contextOf("42");

    await mergeCommands.merge?.run(context);
    expect(trailFor).toHaveBeenCalledWith(context, {
      root: "/repo",
      repo: "corekraft/kore",
      pr: 42,
      rerun: "harness judge merge 42",
    });
    expect(approvalFor).toHaveBeenCalledWith(APPROVED_TRAIL, CURRENT, 42, {
      merge: "harness judge merge 42",
    });
  });

  it("prints the carries the trail names, after the merge line, and nothing else from them", async () => {
    const { context, run, stdout } = contextOf("42");
    run.mockResolvedValueOnce(NOT_BEHIND_MAIN);
    vi.mocked(trailFor).mockResolvedValue({
      ...APPROVED_TRAIL,
      carries: [CARRY],
    });

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(carryLines).toHaveBeenCalledWith([CARRY]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\nCARRY LINES\n",
    );
  });

  it("names the head the approval carried from, and the carries, under --json", async () => {
    const { context, run, stdout } = contextOf("42", {}, true);
    run.mockResolvedValueOnce(NOT_BEHIND_MAIN);
    vi.mocked(trailFor).mockResolvedValue({
      ...APPROVED_TRAIL,
      carries: [CARRY],
    });
    vi.mocked(approvalFor).mockReturnValue(CARRIED_APPROVAL);

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        pr: 42,
        merged: true,
        head: CURRENT,
        approval: {
          kind: "judge",
          by: "kore-judge",
          at: "2026-01-02T03:00:00Z",
          carriedFrom: "0123456789",
        },
        carries: [CARRY],
      })}\n`,
    );
  });
});

describe("harness judge merge: the carries of a refused head", () => {
  it("prints the carries before it refuses a head with no approval on it", async () => {
    const wouldCarry = { ...CARRY, outcome: "would carry" as const };
    const { context, run, stdout } = contextOf("42");
    vi.mocked(trailFor).mockResolvedValue({
      ...APPROVED_TRAIL,
      carries: [wouldCarry],
    });
    vi.mocked(approvalFor).mockImplementation(() => {
      throw new Error("no approval on the head");
    });
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(stdout).toHaveBeenCalledWith("CARRY LINES\n");
    expect(run).not.toHaveBeenCalled();
  });

  it("prints no carry lines when the refused head has no carries", async () => {
    const { context, stdout } = contextOf("42");
    vi.mocked(approvalFor).mockImplementation(() => {
      throw new Error("no approval on the head");
    });
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(stdout).not.toHaveBeenCalled();
  });
});
