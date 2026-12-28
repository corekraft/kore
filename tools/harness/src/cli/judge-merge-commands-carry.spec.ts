import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Carry } from "../judge/index.js";
import { failed, prNumber, checkedPrecheck } from "./judge-shared.js";
import { mergeCommands } from "./judge-merge-commands.js";
import {
  carryJson,
  carryLines,
  targetOf,
  verdictOf,
} from "./judge-merge-verdict.js";
import { contextOf, reportOf } from "./judge-command-support.js";

vi.mock("./judge-merge-tickets.js", () => ({
  planTickets: vi.fn(),
  closeTickets: vi.fn(),
}));
vi.mock("../judge/index.js", () => ({
  mainRedGate: vi.fn(),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  requireJudge: vi.fn(),
  approvalText: vi.fn(
    () => "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  ),
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-merge-verdict.js", () => ({
  targetOf: vi.fn(),
  verdictOf: vi.fn(),
  repoHint: vi.fn(() => ""),
  carryLines: vi.fn(),
  carryJson: vi.fn(),
  squashBodyOf: async () =>
    "Adds the change.\n\nSafety-pattern: feature-flagged",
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
const APPROVAL = {
  kind: "judge" as const,
  login: "kore-judge",
  commit: CURRENT,
  at: "2026-01-02T03:00:00Z",
};
const CARRIED_APPROVAL = { ...APPROVAL, carriedFrom: "0123456789" };
const CARRY: Carry = { from: "0123456789", to: CURRENT, outcome: "carried" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ head: CURRENT }));
  vi.mocked(targetOf).mockResolvedValue({ repo: "corekraft/kore", app: false });
  vi.mocked(verdictOf).mockResolvedValue({ approval: APPROVAL, carries: [] });
  vi.mocked(carryLines).mockReturnValue("CARRY LINES\n");
  vi.mocked(carryJson).mockImplementation((carries) => ({ carries }));
});

describe("harness judge merge: the verdict it merges on", () => {
  it("reads the verdict of the head the precheck verified", async () => {
    const { context } = contextOf("42");

    await mergeCommands.merge?.run(context);
    expect(verdictOf).toHaveBeenCalledWith(
      { context, root: "/repo", repo: "corekraft/kore", pr: 42, app: false },
      CURRENT,
    );
  });

  it("prints the carries the verdict names, after the merge line, and nothing else from them", async () => {
    const { context, stdout } = contextOf("42");
    vi.mocked(verdictOf).mockResolvedValue({
      approval: APPROVAL,
      carries: [CARRY],
    });

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(carryLines).toHaveBeenCalledWith([CARRY]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\nCARRY LINES\n",
    );
  });

  it("names the head the approval carried from, and the carries, under --json", async () => {
    const { context, stdout } = contextOf("42", {}, true);
    vi.mocked(verdictOf).mockResolvedValue({
      approval: CARRIED_APPROVAL,
      carries: [CARRY],
    });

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

describe("harness judge merge: a head whose verdict cannot be read", () => {
  it("refuses the merge and leaves the head unmerged", async () => {
    const { context, run } = contextOf("42");
    const refusal = new Error("no approval on the head");
    vi.mocked(verdictOf).mockRejectedValue(refusal);
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(context, refusal);
  });
});
