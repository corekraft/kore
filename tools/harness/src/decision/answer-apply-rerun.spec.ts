import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ANSWER_COMMAND, type AnswerClose } from "./answer.js";
import { applyAnswer } from "./answer-apply.js";

vi.mock("./answer-reject.js", () => ({
  applyReject: vi.fn(),
  isRejectAnswer: vi.fn(),
  rejectOf: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", () => ({
  applyLabels: vi.fn(),
  liftPause: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const RERUN = "`harness decision approve-all`";
const COMMENT = `sender: the main session (${ANSWER_COMMAND})\nAnswered: approve, so the decision closes on its recommendation, A.`;

const CLOSE: AnswerClose = {
  outcome: "close",
  issue: DECISION,
  comment: COMMENT,
  dependents: [],
  ready: [],
};

function runnerFailingClose(): Runner {
  const run = vi.fn<Runner["run"]>();
  run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
  run.mockResolvedValueOnce({ stdout: "", stderr: "rate limited", code: 1 });
  return { run };
}

describe("applyAnswer names the rerun its target gives when the close fails", () => {
  it("a failed close after the comment names the rerun the target gives", async () => {
    const result = await applyAnswer(
      runnerFailingClose(),
      { repo: REPO, cwd: CWD, rerun: RERUN },
      CLOSE,
    );

    expect(result).toEqual({
      ok: false,
      error: `The answer was posted on #2300, but gh issue close failed: rate limited. Rerun ${RERUN}: it closes the issue and posts nothing new.`,
    });
  });

  it("a failed close with no new comment names the rerun the target gives", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "rate limited", code: 1 });

    const result = await applyAnswer(
      { run },
      { repo: REPO, cwd: CWD, rerun: RERUN },
      { ...CLOSE, comment: undefined },
    );

    expect(result).toEqual({
      ok: false,
      error: `gh issue close failed for #2300: rate limited. Check \`gh auth status\`, then rerun ${RERUN}.`,
    });
  });
});
