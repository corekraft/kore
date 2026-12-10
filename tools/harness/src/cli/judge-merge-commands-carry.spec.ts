import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalFor, trailOf, type Trail } from "../judge/index.js";
import { checkedPrecheck, prNumber } from "./judge-shared.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { contextOf, reportOf } from "./judge-command-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(
    () => "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  ),
  trailOf: vi.fn(),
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
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(async () => "corekraft/kore"),
  reviewersOf: vi.fn(async () => []),
}));

const EARLIER = "0123456789";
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
const CARRY = { from: EARLIER, to: CURRENT, outcome: "carried" as const };
const CARRIED_APPROVAL = {
  kind: "judge" as const,
  login: "kore-judge",
  commit: CURRENT,
  at: "2026-01-02T03:00:00Z",
  carriedFrom: EARLIER,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ head: CURRENT }));
  vi.mocked(trailOf).mockResolvedValue(APPROVED_TRAIL);
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: CURRENT,
    at: "2026-01-02T03:00:00Z",
  });
});

describe("harness judge merge: verdicts carried from an earlier head", () => {
  it("prints each carry on its own line, after the merge line", async () => {
    const { context, stdout } = contextOf("42");
    vi.mocked(trailOf).mockResolvedValue({
      ...APPROVED_TRAIL,
      carries: [CARRY],
    });
    vi.mocked(approvalFor).mockReturnValue(CARRIED_APPROVAL);

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\ncarry: head 0123456 carried to head abc1234\n",
    );
  });

  it("names the head the approval carried from, and each carry, under --json", async () => {
    const { context, stdout } = contextOf("42", {}, true);
    vi.mocked(trailOf).mockResolvedValue({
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
          carriedFrom: EARLIER,
        },
        carries: [CARRY],
      })}\n`,
    );
  });

  it("prints a would-carry line and no carriedFrom when the verdict-carry flag is off", async () => {
    const wouldCarry = { ...CARRY, outcome: "would carry" as const };
    const { context, stdout } = contextOf("42");
    vi.mocked(trailOf).mockResolvedValue({
      ...APPROVED_TRAIL,
      carries: [wouldCarry],
    });

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\ncarry: head 0123456 would carry to head abc1234\n",
    );
  });
});
