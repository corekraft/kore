import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvalText,
  JudgeError,
  mainRedGate,
  summary,
} from "../judge/index.js";
import { targetOf, verdictOf } from "./judge-merge-verdict.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  reviewersOf,
} from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { contextOf, REPO, reportOf, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  requireJudge: vi.fn(),
  approvalText: vi.fn(),
  mainRedGate: vi.fn(),
  MAIN_RED_RULE: "main-red",
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-merge-verdict.js", () => ({
  targetOf: vi.fn(),
  verdictOf: vi.fn(),
  repoHint: vi.fn(() => ""),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
  squashBodyOf: async () =>
    "Adds the change.\n\nSafety-pattern: feature-flagged",
}));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-merge-tickets.js", () => ({
  planTickets: vi.fn(),
  closeTickets: vi.fn(),
}));

const APPROVAL = {
  kind: "judge" as const,
  login: "kore-judge",
  commit: "abc1234",
  at: "2026-01-02T03:00:00Z",
};

beforeEach(() => {
  vi.mocked(verdictOf).mockResolvedValue({ approval: APPROVAL, carries: [] });
  vi.mocked(targetOf).mockResolvedValue({ repo: REPO, app: false });
  vi.mocked(approvalText).mockReturnValue(
    "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  );
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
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

describe("harness judge merge", () => {
  it("re-runs the precheck and squash-merges the head it verified", async () => {
    const { context, run, stdout } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(context, ROOT, REPO, 42, [
      "bot",
    ]);
    expect(run.mock.calls).toEqual([
      [
        "gh",
        [
          "pr",
          "merge",
          "42",
          "--repo",
          REPO,
          "--squash",
          "--body",
          "Adds the change.\n\nSafety-pattern: feature-flagged",
          "--match-head-commit",
          "abc1234",
        ],
        { cwd: ROOT },
      ],
    ]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\n",
    );
  });

  it("records the precheck verdict before it decides whether to merge", async () => {
    const { context } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(record).toHaveBeenCalledWith(context, reportOf());
  });

  it("prints the merge as JSON under --json", async () => {
    const { context, stdout } = contextOf("42", {}, true);
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, merged: true, head: "abc1234", approval: { kind: "judge", by: "kore-judge", at: "2026-01-02T03:00:00Z" } })}\n`,
    );
  });

  it("merges nothing when the precheck does not pass, and says so on stderr", async () => {
    const { context, run, stdout, stderr } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));
    vi.mocked(summary).mockReturnValue("SUMMARY");

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith("SUMMARY");
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "PR #42 was not merged: the precheck did not pass.",
      ),
    );
  });

  it("merges nothing when the precheck reports no head commit to match", async () => {
    const { context, run } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ head: "" }));

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge merge: refusals", () => {
  it("reports a refused gh merge with the head to verify again", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "head moved\n" });
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "gh pr merge failed for PR #42: head moved. If the head moved, rerun `harness judge merge 42` to verify the new commit.",
    );
  });
});

describe("harness judge merge: a PR behind main", () => {
  it("names the PR, behind main and the next step when gh refuses a branch that is behind main", async () => {
    const { context, run } = contextOf("42");
    run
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

describe("harness judge merge: a missing PR number", () => {
  it("hands a missing PR number to the shared failure reporter, and merges nothing", async () => {
    const { context, run } = contextOf(undefined);
    const usage = new JudgeError("Missing or invalid PR number.");
    vi.mocked(prNumber).mockImplementation(() => {
      throw usage;
    });
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(context, usage);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge merge: the approval gate", () => {
  it("merges nothing when the gate refuses the head, and reports the gate's refusal", async () => {
    const { context, run } = contextOf("42");
    const refusal = new JudgeError(
      "PR #42 was not merged: the judge sent head abc1234 back",
    );
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(verdictOf).mockRejectedValue(refusal);
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(context, refusal);
  });

  it("asks for the verdict of the verified head in the target repository", async () => {
    const { context } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(verdictOf).toHaveBeenCalledWith(
      { context, root: ROOT, repo: REPO, pr: 42, app: false },
      "abc1234",
    );
  });
});

describe("harness judge merge: the main-red gate", () => {
  const REFUSAL = "main is red. PR #42 was not merged.";

  beforeEach(() => {
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    vi.mocked(mainRedGate).mockResolvedValue(undefined);
  });

  it("refuses to squash while main is red, in enforce mode", async () => {
    vi.mocked(mainRedGate).mockResolvedValue({
      mode: "enforce",
      refusal: REFUSAL,
    });
    const { context, run } = contextOf("42");
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--squash"]),
      expect.anything(),
    );
    const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
    expect((error as Error).message).toBe(REFUSAL);
  });

  it("lists a red main as audited and still squashes, in audit mode", async () => {
    vi.mocked(mainRedGate).mockResolvedValue({
      mode: "audit",
      refusal: REFUSAL,
    });
    const { context, stdout } = contextOf("42");

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `audit: main-red fail (${REFUSAL}); logged, did not block the merge\n`,
      ),
    );
  });
});
