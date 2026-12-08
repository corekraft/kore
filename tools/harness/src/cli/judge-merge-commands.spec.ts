import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvalFor,
  approvalText,
  JudgeError,
  summary,
  trailOf,
  type Trail,
} from "../judge/index.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { mergeRelease, refuseMerged } from "./judge-merge-release.js";
import { contextOf, REPO, reportOf, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(),
  trailOf: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-merge-release.js");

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
  vi.mocked(trailOf).mockResolvedValue(JUDGE_APPROVED);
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
});
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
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
    vi.mocked(repoOf).mockResolvedValue(REPO);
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
    vi.mocked(approvalFor).mockImplementation(() => {
      throw refusal;
    });
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(context, refusal);
  });

  it("asks the gate about the verified head, with the approve and merge commands to rerun", async () => {
    const { context } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(approvalFor).toHaveBeenCalledWith(JUDGE_APPROVED, "abc1234", 42, {
      merge: "harness judge merge 42",
    });
  });

  it("reads the verdict of the verified head through the owner's login", async () => {
    const { context } = contextOf("42");
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    vi.mocked(repoOf).mockResolvedValue(REPO);
    await mergeCommands.merge?.run(context);
    expect(trailOf).toHaveBeenCalledWith(context, {
      root: ROOT,
      repo: REPO,
      pr: 42,
      owner: "junners",
      rerun: "harness judge merge 42",
    });
  });
});

describe("harness judge merge: which function takes a release pull request", () => {
  beforeEach(() => {
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(repoOf).mockResolvedValue(REPO);
    vi.mocked(failed).mockReturnValue(1);
  });

  const merge = async (result: "pass" | "fail") => {
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ ok: result === "pass", releaseProof: { result } }),
    );
    const { context, run, stderr } = contextOf("42");
    const code = await mergeCommands.merge?.run(context);
    const target = { context, root: ROOT, repo: REPO, pr: 42 };
    return { code, run, stderr, target };
  };

  it("asks whether it is merged, then hands the proven head to the release steps", async () => {
    const { code, run, target } = await merge("pass");

    expect(code).toBe(0);
    expect(refuseMerged).toHaveBeenCalledWith(target);
    expect(mergeRelease).toHaveBeenCalledWith({ ...target, head: "abc1234" });
    expect(run).not.toHaveBeenCalled();
  });

  it("asks only whether it is merged when the precheck refuses it", async () => {
    const { code, run, target } = await merge("fail");

    expect(code).toBe(1);
    expect(refuseMerged).toHaveBeenCalledWith(target);
    expect(mergeRelease).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("reports the merged refusal in place of the precheck's", async () => {
    const merged = new JudgeError("PR #42 is already merged");
    vi.mocked(refuseMerged).mockRejectedValue(merged);

    const { code, stderr, target } = await merge("fail");
    expect(code).toBe(1);
    expect(failed).toHaveBeenCalledWith(target.context, merged);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("calls neither for a pull request with no release proof", async () => {
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    await mergeCommands.merge?.run(contextOf("42").context);
    expect(refuseMerged).not.toHaveBeenCalled();
    expect(mergeRelease).not.toHaveBeenCalled();
  });
});
