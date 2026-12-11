import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalFor, approvalText, type Trail } from "../judge/index.js";
import { trailFor } from "./judge-verdict.js";
import { checkedPrecheck, failed, prNumber, repoOf } from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { mergeCommands } from "./judge-merge-commands.js";
import {
  contextOf,
  NOT_BEHIND_MAIN,
  REPO,
  reportOf,
  ROOT,
} from "./judge-command-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(),
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn() }));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
}));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));

const COMPARE_CALL = [
  "gh",
  ["api", `repos/${REPO}/compare/main...abc1234`, "--jq", ".behind_by"],
  { cwd: ROOT },
];
const COMPARE_BEHIND = { code: 0, stdout: "2\n", stderr: "" };
const BEHIND_MESSAGE =
  "PR #42 was not merged: its branch is behind main. Next step: the orchestrator tells the writer to merge origin/main into its branch (never rebase or force-push), or run `gh pr update-branch 42`; then rerun `harness judge merge 42` once its checks pass.";

const JUDGE_APPROVED: Trail = {
  approvals: [
    {
      kind: "judge",
      login: "kore-judge",
      commit: "abc1234",
      at: "2026-01-02T03:00:00Z",
    },
  ],
  sendBacks: [],
};

beforeEach(() => {
  vi.mocked(trailFor).mockResolvedValue(JUDGE_APPROVED);
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: "abc1234",
    at: "2026-01-02T03:00:00Z",
  });
  vi.mocked(approvalText).mockReturnValue(
    "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  );
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(repoOf).mockResolvedValue(REPO);
});
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

describe("harness judge merge: a branch behind main, read before the merge", () => {
  it("refuses a branch behind main before gh merges it, and names the next step", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce(COMPARE_BEHIND);
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run.mock.calls).toEqual([COMPARE_CALL]);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(BEHIND_MESSAGE);
  });

  it("merges nothing and names the rerun when the distance from main cannot be read", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "no network\n" });
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run.mock.calls).toEqual([COMPARE_CALL]);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(
      "PR #42 was not merged: could not read whether its branch is behind main. Run `gh api repos/corekraft/kore/compare/main...abc1234` to read it, then rerun `harness judge merge 42` once it can be read.",
    );
  });

  it("never reads main for a release pull request, whose branch nobody updates", async () => {
    const { context, run } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ releaseProof: { result: "pass" } }),
    );

    await mergeCommands.merge?.run(context);
    expect(run.mock.calls).not.toContainEqual(COMPARE_CALL);
  });
});

describe("harness judge merge: a PR behind main", () => {
  it("names the PR, behind main and the next step when gh refuses a branch that is behind main", async () => {
    const { context, run } = contextOf("42");
    run
      .mockResolvedValueOnce(NOT_BEHIND_MAIN)
      .mockResolvedValueOnce({
        code: 1,
        stdout: "",
        stderr: "head branch is out of date\n",
      })
      .mockResolvedValueOnce({
        code: 0,
        stdout: '{"mergeStateStatus":"BEHIND"}\n',
        stderr: "",
      });
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(
      "PR #42 was not merged: its branch is behind main. Next step: the orchestrator tells the writer to merge origin/main into its branch (never rebase or force-push), or run `gh pr update-branch 42`; then rerun `harness judge merge 42` once its checks pass.",
    );
  });

  it("keeps the gh refusal unchanged when the PR is not behind main", async () => {
    const { context, run } = contextOf("42");
    run
      .mockResolvedValueOnce(NOT_BEHIND_MAIN)
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: "head moved\n" })
      .mockResolvedValueOnce({
        code: 0,
        stdout: '{"mergeStateStatus":"CLEAN"}\n',
        stderr: "",
      });
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(
      "gh pr merge failed for PR #42: head moved. If the head moved, rerun `harness judge merge 42` to verify the new commit.",
    );
  });

  it("keeps the gh refusal unchanged when the merge state cannot be read", async () => {
    const { context, run } = contextOf("42");
    run
      .mockResolvedValueOnce(NOT_BEHIND_MAIN)
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: "head moved\n" })
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: "no network\n" });
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(
      "gh pr merge failed for PR #42: head moved. If the head moved, rerun `harness judge merge 42` to verify the new commit.",
    );
  });
});
