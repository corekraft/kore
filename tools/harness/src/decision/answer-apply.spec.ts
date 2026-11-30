import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ANSWER_COMMAND, applyAnswer, type AnswerClose } from "./answer.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";

vi.mock("./answer-reject.js", () => ({
  applyReject: vi.fn(),
  isRejectAnswer: vi.fn(),
  rejectOf: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const COMMENT = `sender: the main session (${ANSWER_COMMAND})\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`;

const CLOSE: AnswerClose = {
  outcome: "close",
  issue: DECISION,
  comment: COMMENT,
  dependents: [],
  ready: [],
};

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: undefined,
  dependents: [],
  direct: [],
  notice: "notice",
};

describe("applyAnswer hands a reject to applyReject", () => {
  it("performs a reject through applyReject with the same runner and target, and runs no gh call itself", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    vi.mocked(applyReject).mockResolvedValueOnce({ ok: true, commentUrl: URL });

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(applyReject).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: CWD },
      REJECT,
    );
    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });
});

describe("applyAnswer performs the action through the injected runner", () => {
  it("posts the sender-lined comment through gh, then closes the issue", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "comment", "2300", "--repo", REPO, "--body-file", "-"],
        { cwd: CWD, input: COMMENT },
      ],
      ["gh", ["issue", "close", "2300", "--repo", REPO], { cwd: CWD }],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });

  it("a failed comment closes nothing and says so", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "boom", code: 1 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2300: boom. Check `gh auth status`, then rerun; nothing was closed.",
    });
  });

  it("a failed close after the comment names the rerun, which posts nothing new", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    run.mockResolvedValueOnce({ stdout: "", stderr: "rate limited", code: 1 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(result).toEqual({
      ok: false,
      error:
        "The answer was posted on #2300, but gh issue close failed: rate limited. Rerun the answer: it closes the issue and posts nothing new.",
    });
  });

  it("an action with no new comment only closes the issue", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const runner: Runner = { run };

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...CLOSE, comment: undefined },
    );

    expect(run.mock.calls).toEqual([
      ["gh", ["issue", "close", "2300", "--repo", REPO], { cwd: CWD }],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});
