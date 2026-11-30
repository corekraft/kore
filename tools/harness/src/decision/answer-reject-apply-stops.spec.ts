import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";

vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", () => ({
  liftPause: vi.fn(),
}));
vi.mock("./answer-hold.js", () => ({
  resumeOf: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const DECISION_COMMENT = `sender: the main session (${ANSWER_COMMAND})\nRejected: the decision closes as not planned.\nAffected, not unblocked: 2 open issues transitively: #2301, #2302.\nSent to triage: #2301.`;
const NOTICE = `sender: the main session (${ANSWER_COMMAND})\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: DECISION_COMMENT,
  dependents: [2301, 2302],
  direct: [2301],
  notice: NOTICE,
};

function ok(stdout = "") {
  return { stdout, stderr: "", code: 0 };
}

function failed(stderr: string) {
  return { stdout: "", stderr, code: 1 };
}

/** The gh read of one dependent with no notice and no label on it. */
function emptyView() {
  return ok(JSON.stringify({ comments: [], labels: [] }));
}

function runnerWith(...results: ReturnType<typeof ok>[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { run, runner };
}

describe("applyReject stops on the first failed step and names the rerun", () => {
  it("a failed decision comment closes nothing and touches no dependent", async () => {
    const { run, runner } = runnerWith(failed("boom"));

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2300: boom. Check `gh auth status`, then rerun; nothing was closed.",
    });
  });

  it("a failed read of a dependent stops before the close, and the rerun posts nothing twice", async () => {
    const { run, runner } = runnerWith(ok(`${URL}\n`), failed("rate limited"));

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue view failed for #2301: rate limited. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });

  it("a failed notice stops before the label and the close", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      emptyView(),
      failed("boom"),
    );

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2301: boom. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });

  it("a failed label stops before the close", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      emptyView(),
      ok(URL),
      failed("boom"),
    );

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(4);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue edit failed for #2301: boom. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });
});

describe("applyReject closes as not planned once its notices and labels are done", () => {
  it("a failed close after the notices names the rerun, which closes without posting anything new", async () => {
    const { runner } = runnerWith(
      ok(`${URL}\n`),
      emptyView(),
      ok(URL),
      ok(),
      failed("rate limited"),
    );

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(result).toEqual({
      ok: false,
      error:
        "gh issue close failed for #2300: rate limited. Rerun the answer: it closes the issue and posts nothing new.",
    });
  });

  it("a reject with no dependent and no new comment only closes the issue as not planned", async () => {
    const { run, runner } = runnerWith(ok());

    const result = await applyReject(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined, dependents: [], direct: [] },
    );

    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});
